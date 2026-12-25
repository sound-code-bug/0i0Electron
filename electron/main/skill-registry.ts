import fs from 'node:fs/promises'
import { watch, type Dirent, type FSWatcher } from 'node:fs'
import path from 'node:path'

import { parse as parseYaml } from 'yaml'

export type LocalSkillStatus = 'available' | 'unavailable'
export type LocalCapabilityKind = 'skill' | 'plugin'

export interface SkillRegistryEntry {
  /** 路由和 IPC 使用的稳定 ID；优先取 frontmatter.id，否则取目录名。 */
  id: string
  name: string
  desc: string
  kind: LocalCapabilityKind
  path: string
  directory: string
  status: LocalSkillStatus
  error?: string
  updatedAt: number
}

export interface SkillRegistrySnapshot {
  ownerUid: string
  root: string
  revision: number
  scannedAt: number
  entries: SkillRegistryEntry[]
  unavailableCount: number
  watching: boolean
  config: LocalSkillConfig
}

export interface SkillRegistryChange extends SkillRegistrySnapshot {
  added: string[]
  changed: string[]
  unlinked: string[]
}

export interface LoadedLocalSkill extends SkillRegistryEntry {
  content: string
  body: string
  resources: string[]
}

export interface LocalSkillRoutingConfig {
  skillAutoMatch: boolean
  fallbackToMainModel: boolean
  confidenceThreshold: number
  routerTimeoutMs: number
}

export interface LocalSkillConfig {
  version: 1
  uid: string
  preferences: Record<string, unknown>
  routing: LocalSkillRoutingConfig
}

interface ParsedSkillFile {
  content: string
  body: string
  name: string
  desc: string
  id?: string
}

interface ParsedPluginManifest {
  id?: string
  name: string
  desc: string
}

const MAX_SKILL_FILE_BYTES = 1024 * 1024
/** 技能子文件（references/*.md 等）单次读取上限，超出截断并标记 truncated。 */
const MAX_RESOURCE_FILE_BYTES = 256 * 1024
const MAX_SCAN_DEPTH = 4
const CHANGE_DEBOUNCE_MS = 120

function normalizeRelative(value: string): string {
  return value.replace(/\\/g, '/').replace(/^\.\/+/, '')
}

function frontmatterBlock(content: string): { raw: string; body: string } {
  const source = content.replace(/^\uFEFF/, '')
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source)
  if (!match) {
    throw new Error('缺少 YAML frontmatter（文件必须以 --- 开头，并用 --- 结束头部）')
  }
  return {
    raw: match[1],
    body: source.slice(match[0].length).trim(),
  }
}

function normalizeSkillId(raw: string, fallback: string): string {
  const value = String(raw || fallback)
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]+/g, '')
    .trim()
  if (!value) throw new Error('技能 ID 不能为空')
  return value.slice(0, 160)
}

export function parseSkillFile(content: string, fallbackId: string): ParsedSkillFile {
  const { raw, body } = frontmatterBlock(content)
  let metadata: unknown
  try {
    metadata = parseYaml(raw, { maxAliasCount: 20 })
  } catch (error) {
    throw new Error(
      `YAML 解析失败：${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('YAML frontmatter 必须是对象')
  }

  const record = metadata as Record<string, unknown>
  const name = String(record.name ?? '').trim()
  const desc = String(record.description ?? record.desc ?? '').trim()
  if (!name) throw new Error('frontmatter 缺少 name')
  if (!desc) throw new Error('frontmatter 缺少 description')

  return {
    content,
    body,
    name: name.slice(0, 200),
    desc: desc.slice(0, 2000),
    ...(record.id ? { id: normalizeSkillId(String(record.id), fallbackId) } : {}),
  }
}

async function collectSkillFiles(root: string): Promise<string[]> {
  const files: string[] = []

  async function walk(directory: string, depth: number): Promise<void> {
    let entries: Dirent[]
    try {
      entries = await fs.readdir(directory, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }

    const skillFile = entries.find(
      (entry) => entry.isFile() && entry.name.toLowerCase() === 'skill.md',
    )
    if (skillFile) {
      files.push(path.join(directory, skillFile.name))
    }
    if (depth >= MAX_SCAN_DEPTH) return

    const children = entries
      .filter((entry) => entry.isDirectory())
      .sort((left, right) => left.name.localeCompare(right.name))
    for (const child of children) {
      await walk(path.join(directory, child.name), depth + 1)
    }
  }

  await walk(root, 0)
  return files
}

async function collectPluginManifests(root: string): Promise<string[]> {
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => [])
  const files: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const manifest = path.join(root, entry.name, 'plugin.json')
    const exists = await fs.stat(manifest).then((stat) => stat.isFile()).catch(() => false)
    if (exists) files.push(manifest)
  }
  return files
}

export function parsePluginManifest(
  content: string,
  fallbackId: string,
): ParsedPluginManifest {
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch (error) {
    throw new Error(
      `plugin.json 解析失败：${error instanceof Error ? error.message : String(error)}`,
    )
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('plugin.json 必须是对象')
  }
  const record = value as Record<string, unknown>
  const name = String(record.name ?? '').trim()
  const desc = String(record.description ?? record.desc ?? '').trim()
  if (!name) throw new Error('plugin.json 缺少 name')
  if (!desc) throw new Error('plugin.json 缺少 description')

  return {
    ...(record.id ? { id: normalizeSkillId(String(record.id), fallbackId) } : {}),
    name: name.slice(0, 200),
    desc: desc.slice(0, 2000),
  }
}

async function migrateLegacyCapabilityLayout(root: string): Promise<void> {
  const skillsRoot = path.join(root, 'skills')
  await Promise.all([
    fs.mkdir(skillsRoot, { recursive: true }),
    fs.mkdir(path.join(root, 'plugins'), { recursive: true }),
    fs.mkdir(path.join(root, 'tools'), { recursive: true }),
  ])
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    if (
      !entry.isDirectory() ||
      ['skills', 'plugins', 'tools'].includes(entry.name)
    ) {
      continue
    }
    const source = path.join(root, entry.name)
    const hasSkill = await fs
      .stat(path.join(source, 'SKILL.md'))
      .then((stat) => stat.isFile())
      .catch(() => false)
    if (entry.name.startsWith('system-plugin-')) {
      // 这些是旧版把插件错当成 Skill 生成的目录，迁移后由 plugin.json 取代。
      await fs.rm(source, { recursive: true, force: true }).catch(() => undefined)
      continue
    }
    if (!hasSkill) continue
    const target = path.join(skillsRoot, entry.name)
    const targetExists = await fs
      .stat(target)
      .then(() => true)
      .catch(() => false)
    if (targetExists) continue
    try {
      await fs.rename(source, target)
    } catch {
      await fs.cp(source, target, { recursive: true, force: false })
    }
  }
}

function snapshotMap(entries: SkillRegistryEntry[]): Map<string, string> {
  return new Map(
    entries.map((entry) => [
      entry.id,
      `${entry.kind}\0${entry.status}\0${entry.name}\0${entry.desc}\0${entry.updatedAt}`,
    ]),
  )
}

function skillConfigDocument(
  uid: string,
  existing: unknown = null,
): string {
  const previous =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {}
  const previousPreferences =
    previous.preferences &&
    typeof previous.preferences === 'object' &&
    !Array.isArray(previous.preferences)
      ? (previous.preferences as Record<string, unknown>)
      : {}
  const previousRouting =
    previous.routing &&
    typeof previous.routing === 'object' &&
    !Array.isArray(previous.routing)
      ? (previous.routing as Record<string, unknown>)
      : {}
  const threshold = Number(previousRouting.confidenceThreshold)
  const timeout = Number(previousRouting.routerTimeoutMs)
  const config: LocalSkillConfig = {
    version: 1,
    uid,
    preferences: previousPreferences,
    routing: {
      skillAutoMatch: previousRouting.skillAutoMatch !== false,
      fallbackToMainModel: previousRouting.fallbackToMainModel !== false,
      confidenceThreshold:
        Number.isFinite(threshold) && threshold >= 0 && threshold <= 1
          ? threshold
          : 0.8,
      routerTimeoutMs:
        Number.isFinite(timeout) && timeout >= 500 && timeout <= 15000
          ? Math.round(timeout)
          : 3000,
    },
  }
  return `${JSON.stringify(config, null, 2)}\n`
}

export class SkillRegistry {
  private snapshot: SkillRegistrySnapshot
  private watcher: FSWatcher | null = null
  private refreshPromise: Promise<SkillRegistrySnapshot> | null = null
  private refreshAgain = false
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private onChange: ((change: SkillRegistryChange) => void) | null = null
  private revisions = 0

  constructor(
    private readonly root: string,
    private readonly ownerUid: string,
  ) {
    this.snapshot = {
      ownerUid,
      root,
      revision: 0,
      scannedAt: 0,
      entries: [],
      unavailableCount: 0,
      watching: false,
      config: {
        version: 1,
        uid: ownerUid,
        preferences: {},
        routing: {
          skillAutoMatch: true,
          fallbackToMainModel: true,
          confidenceThreshold: 0.8,
          routerTimeoutMs: 3000,
        },
      },
    }
  }

  getSnapshot(): SkillRegistrySnapshot {
    return {
      ...this.snapshot,
      entries: this.snapshot.entries.map((entry) => ({ ...entry })),
      config: {
        ...this.snapshot.config,
        preferences: { ...this.snapshot.config.preferences },
        routing: {
          ...this.snapshot.config.routing,
        },
      },
    }
  }

  async start(
    onChange?: (change: SkillRegistryChange) => void,
  ): Promise<SkillRegistrySnapshot> {
    this.onChange = onChange ?? null
    await fs.mkdir(this.root, { recursive: true }).catch(() => undefined)
    const initial = await this.refresh()
    this.startWatcher()
    return {
      ...initial,
      watching: Boolean(this.watcher),
    }
  }

  stop(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = null
    this.watcher?.close()
    this.watcher = null
    this.onChange = null
    this.snapshot = { ...this.snapshot, watching: false }
  }

  async refresh(): Promise<SkillRegistrySnapshot> {
    if (this.refreshPromise) {
      this.refreshAgain = true
      return this.refreshPromise
    }

    this.refreshPromise = this.scan()
    try {
      return await this.refreshPromise
    } finally {
      this.refreshPromise = null
      if (this.refreshAgain) {
        this.refreshAgain = false
        void this.refresh()
      }
    }
  }

  async load(id: string): Promise<LoadedLocalSkill> {
    const requested = String(id ?? '').trim()
    let entry = this.snapshot.entries.find((item) => item.id === requested)
    if (!entry) {
      await this.refresh()
      entry = this.snapshot.entries.find((item) => item.id === requested)
    }
    if (!entry) throw new Error(`未找到本地技能：${requested}`)
    if (entry.status !== 'available') {
      throw new Error(entry.error || '该技能当前不可用')
    }

    const stat = await fs.stat(entry.path)
    if (!stat.isFile()) throw new Error('能力定义文件不存在')
    if (stat.size > MAX_SKILL_FILE_BYTES) {
      throw new Error('能力定义文件超过 1 MB，已拒绝加载')
    }
    const content = await fs.readFile(entry.path, 'utf8')
    const resources = await fs
      .readdir(entry.directory, { withFileTypes: true })
      .then((items) =>
        items
          .filter(
            (item) =>
              item.isFile() &&
              !['skill.md', 'plugin.json'].includes(item.name.toLowerCase()),
          )
          .map((item) => normalizeRelative(item.name)),
      )
      .catch(() => [])

    if (entry.kind === 'plugin') {
      const parsed = parsePluginManifest(content, entry.id)
      return {
        ...entry,
        name: parsed.name,
        desc: parsed.desc,
        content,
        body: content,
        resources,
      }
    }

    const parsed = parseSkillFile(content, entry.id)
    return {
      ...entry,
      name: parsed.name,
      desc: parsed.desc,
      content: parsed.content,
      body: parsed.body,
      resources,
    }
  }

  /**
   * 读取技能目录内的单个文件（references/、scripts/、assets/ 下的资源）。
   *
   * 边界：路径必须是相对路径、不能是绝对路径、不能出现 `..`，
   * 解析后必须仍在技能目录内；只允许文本，超过上限截断并显式告知。
   * 这是给模型按需读 references/x.md 用的第三条递进层级——
   * 只有真正需要那一章时才花 token。
   */
  async readResource(
    id: string,
    relativePath: string,
  ): Promise<{ content: string; path: string; size: number; truncated: boolean }> {
    const requested = String(id ?? '').trim()
    let entry = this.snapshot.entries.find((item) => item.id === requested)
    if (!entry) {
      await this.refresh()
      entry = this.snapshot.entries.find((item) => item.id === requested)
    }
    if (!entry) throw new Error(`未找到本地技能：${requested}`)
    if (entry.status !== 'available') {
      throw new Error(entry.error || '该技能当前不可用')
    }

    if (entry.kind !== 'skill') throw new Error('只能读取技能子文件')
    const raw = String(relativePath ?? '').trim().replace(/\\/g, '/')
    if (!raw) throw new Error('缺少文件路径')
    if (path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) {
      throw new Error('只允许技能目录内的相对路径')
    }
    if (/[:\u0000-\u001f\u007f]/.test(raw) || raw.split('/').some((part) => !part || /[. ]$/.test(part))) {
      throw new Error('无效的技能文件路径')
    }

    const root = await fs.realpath(entry.directory)
    const target = await fs.realpath(path.resolve(root, raw)).catch(() => null)
    if (!target) throw new Error(`技能文件不存在：${raw}`)
    const relative = path.relative(root, target)
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw new Error('路径不能越过技能目录')
    }

    const stat = await fs.stat(target).catch(() => null)
    if (!stat || !stat.isFile()) throw new Error(`技能文件不存在：${raw}`)
    if (stat.size > MAX_RESOURCE_FILE_BYTES) {
      const content = await fs.readFile(target, 'utf8')
      return {
        content: content.slice(0, MAX_RESOURCE_FILE_BYTES),
        path: raw,
        size: stat.size,
        truncated: true,
      }
    }
    const content = await fs.readFile(target, 'utf8')
    return { content, path: raw, size: stat.size, truncated: false }
  }

  private async scan(): Promise<SkillRegistrySnapshot> {
    const previous = this.snapshot
    await migrateLegacyCapabilityLayout(this.root)
    const skillsRoot = path.join(this.root, 'skills')
    const pluginsRoot = path.join(this.root, 'plugins')
    const files = await collectSkillFiles(skillsRoot).catch(() => [])
    const pluginFiles = await collectPluginManifests(pluginsRoot)
    const parsedEntries: SkillRegistryEntry[] = []
    const usedIds = new Map<string, number>()

    for (const file of files.sort((left, right) => left.localeCompare(right))) {
      const directory = path.dirname(file)
      const relativeDirectory = normalizeRelative(path.relative(skillsRoot, directory)) || '.'
      const fallbackId = relativeDirectory === '.' ? 'root-skill' : relativeDirectory
      const stat = await fs.stat(file).catch(() => null)
      const updatedAt = stat?.mtimeMs ?? Date.now()

      try {
        if (!stat?.isFile()) throw new Error('SKILL.md 不可读取')
        if (stat.size > MAX_SKILL_FILE_BYTES) {
          throw new Error('SKILL.md 超过 1 MB')
        }
        const content = await fs.readFile(file, 'utf8')
        const parsed = parseSkillFile(content, fallbackId)
        const baseId = normalizeSkillId(parsed.id || fallbackId, fallbackId)
        const seen = usedIds.get(baseId) ?? 0
        usedIds.set(baseId, seen + 1)
        const id = seen === 0 ? baseId : `${baseId}#${seen + 1}`
        parsedEntries.push({
          id,
          name: parsed.name,
          desc: parsed.desc,
          kind: 'skill',
          path: file,
          directory,
          status: 'available',
          updatedAt,
          ...(seen > 0
            ? { error: `技能 ID 重复：${baseId}；此条已改用 ${id}` }
            : {}),
        })
      } catch (error) {
        const baseId = fallbackId
        const seen = usedIds.get(baseId) ?? 0
        usedIds.set(baseId, seen + 1)
        parsedEntries.push({
          id: seen === 0 ? baseId : `${baseId}#${seen + 1}`,
          name: path.basename(directory) || '未命名技能',
          desc: '',
          kind: 'skill',
          path: file,
          directory,
          status: 'unavailable',
          error: error instanceof Error ? error.message : String(error),
          updatedAt,
        })
      }
    }

    for (const file of pluginFiles.sort((left, right) => left.localeCompare(right))) {
      const directory = path.dirname(file)
      const directoryName = path.basename(directory)
      const fallbackId = directoryName || 'plugin'
      const stat = await fs.stat(file).catch(() => null)
      const updatedAt = stat?.mtimeMs ?? Date.now()
      try {
        if (!stat?.isFile()) throw new Error('plugin.json 不可读取')
        if (stat.size > MAX_SKILL_FILE_BYTES) throw new Error('plugin.json 超过 1 MB')
        const content = await fs.readFile(file, 'utf8')
        const parsed = parsePluginManifest(content, fallbackId)
        const baseId = normalizeSkillId(parsed.id || fallbackId, fallbackId)
        const seen = usedIds.get(baseId) ?? 0
        usedIds.set(baseId, seen + 1)
        parsedEntries.push({
          id: seen === 0 ? baseId : `${baseId}#${seen + 1}`,
          name: parsed.name,
          desc: parsed.desc,
          kind: 'plugin',
          path: file,
          directory,
          status: 'available',
          updatedAt,
        })
      } catch (error) {
        const seen = usedIds.get(fallbackId) ?? 0
        usedIds.set(fallbackId, seen + 1)
        parsedEntries.push({
          id: seen === 0 ? fallbackId : `${fallbackId}#${seen + 1}`,
          name: directoryName || '未命名插件',
          desc: '',
          kind: 'plugin',
          path: file,
          directory,
          status: 'unavailable',
          error: error instanceof Error ? error.message : String(error),
          updatedAt,
        })
      }
    }

    const before = snapshotMap(previous.entries)
    const after = snapshotMap(parsedEntries)
    const added = [...after.keys()].filter((id) => !before.has(id))
    const unlinked = [...before.keys()].filter((id) => !after.has(id))
    const changed = [...after.keys()].filter(
      (id) => before.has(id) && before.get(id) !== after.get(id),
    )
    const configPath = path.join(this.root, 'config.json')
    const existingConfigRaw = await fs
      .readFile(configPath, 'utf8')
      .catch(() => '')
    let existingConfig: unknown = null
    try {
      existingConfig = existingConfigRaw ? JSON.parse(existingConfigRaw) : null
    } catch {
      existingConfig = null
    }
    const configDocument = skillConfigDocument(
      this.ownerUid,
      existingConfig,
    )
    if (configDocument !== existingConfigRaw) {
      await fs
        .writeFile(configPath, configDocument, 'utf8')
        .catch((error) => {
          console.warn('[skill-registry] failed to write config.json', error)
        })
    }
    const config = JSON.parse(configDocument) as LocalSkillConfig

    this.revisions += 1
    this.snapshot = {
      ownerUid: this.ownerUid,
      root: this.root,
      revision: this.revisions,
      scannedAt: Date.now(),
      entries: parsedEntries,
      unavailableCount: parsedEntries.filter((entry) => entry.status === 'unavailable').length,
      watching: Boolean(this.watcher),
      config,
    }

    // 兼容上一版生成文件，配置迁移到 config.json 后移除旧文件。
    await fs.rm(path.join(this.root, 'api.md'), { force: true }).catch(() => undefined)

    if (previous.scannedAt > 0) {
      this.onChange?.({
        ...this.getSnapshot(),
        added,
        changed,
        unlinked,
      })
    }
    return this.getSnapshot()
  }

  private scheduleRefresh(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.refresh().catch((error) => {
        console.warn('[skill-registry] refresh failed', error)
      })
    }, CHANGE_DEBOUNCE_MS)
  }

  private startWatcher(): void {
    if (this.watcher) return
    try {
      this.watcher = watch(this.root, { recursive: true }, (_event, fileName) => {
        const changedName = path.basename(String(fileName ?? '')).toLowerCase()
        // 注册表文件是本类生成的派生产物，不能反向触发扫描形成写入循环。
        if (
          changedName.startsWith('config.json.tmp') ||
          changedName === 'api.md'
        ) {
          return
        }
        this.scheduleRefresh()
      })
      this.watcher.on('error', (error) => {
        console.warn('[skill-registry] watcher error', error)
      })
      this.snapshot = { ...this.snapshot, watching: true }
    } catch (error) {
      console.warn('[skill-registry] recursive watch unavailable', error)
      this.snapshot = { ...this.snapshot, watching: false }
    }
  }
}
