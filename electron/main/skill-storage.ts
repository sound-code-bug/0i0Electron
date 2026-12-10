import fs from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import path from 'node:path'

import type { SkillInjection } from './skill-injections'

export interface LocalSkillPayload {
  skillId: number
  createdByAgentId?: number
  name: string
  description?: string
  category?: string
  version?: string
  body?: string
  allowedTools?: string[]
  tags?: string[]
  source?: string
  /** 什么时候该用这个技能（写进 frontmatter，模型据此判断是否触发） */
  whenToUse?: string
  /** 技能目录里附带的文件：参考资料、模板、脚本等 */
  resources?: LocalSkillResource[]
  /** 可直接执行的入口脚本（必须同时出现在 resources 里） */
  entrypoints?: LocalSkillEntrypoint[]
  /** 需要的宿主接口，运行时由主进程解析并注入 */
  injections?: SkillInjection[]
}

/** 技能目录内的附带文件，path 必须是相对技能目录的路径 */
export interface LocalSkillResource {
  path: string
  content: string
  description?: string
}

export interface LocalSkillEntrypoint {
  /** 相对路径，指向 resources 中的脚本 */
  path: string
  runtime: 'node' | 'python' | 'powershell' | 'shell'
  description?: string
}

export interface SystemPluginSkillPayload {
  key: string
  label: string
  description: string
  tools: string[]
}

/** 把相对路径安全地拼到技能目录下，拒绝绝对路径与 ../ 越界 */
export function resolveSkillFile(root: string, relative: string): string {
  const cleaned = String(relative ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim()
  if (!cleaned) throw new Error('技能文件路径不能为空')
  if (cleaned.split('/').some((segment) => segment === '..')) {
    throw new Error(`技能文件路径不能包含 ..：${relative}`)
  }
  const base = path.resolve(root)
  const target = path.resolve(base, cleaned)
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`技能文件路径越界：${relative}`)
  }
  return target
}

function safeSlug(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'skill'
}

function yamlString(value: string): string {
  return JSON.stringify(value)
}

async function writeTextIfChanged(file: string, content: string): Promise<boolean> {
  const current = await fs.readFile(file, 'utf8').catch(() => null)
  if (current === content) return false
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, content, 'utf8')
  return true
}

export function buildSkillMarkdown(payload: LocalSkillPayload): string {
  const name = String(payload.name ?? '').trim() || '未命名技能'
  const description = String(payload.description ?? '').trim()
  const category = String(payload.category ?? 'skill').trim() || 'skill'
  const version = String(payload.version ?? '1.0.0').trim() || '1.0.0'
  const source = String(payload.source ?? 'custom').trim() || 'custom'
  const createdByAgentId = Math.max(
    0,
    Math.trunc(Number(payload.createdByAgentId) || 0),
  )
  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : []
  const allowedTools = Array.isArray(payload.allowedTools)
    ? payload.allowedTools.map((name) => String(name).trim()).filter(Boolean)
    : []
  const body = String(payload.body ?? '').trim() || description
  const whenToUse = String(payload.whenToUse ?? '').trim()
  const resources = Array.isArray(payload.resources) ? payload.resources : []
  const entrypoints = Array.isArray(payload.entrypoints) ? payload.entrypoints : []

  const entrypointLines = entrypoints.length
    ? [
        'entrypoints:',
        ...entrypoints.flatMap((entry) => [
          `  - path: ${yamlString(entry.path)}`,
          `    runtime: ${yamlString(entry.runtime)}`,
          ...(entry.description
            ? [`    description: ${yamlString(entry.description)}`]
            : []),
        ]),
      ]
    : ['entrypoints: []']

  const resourceLines = resources.length
    ? [
        'resources:',
        ...resources.flatMap((resource) => [
          `  - path: ${yamlString(resource.path)}`,
          ...(resource.description
            ? [`    description: ${yamlString(resource.description)}`]
            : []),
        ]),
      ]
    : ['resources: []']

  const injections = Array.isArray(payload.injections) ? payload.injections : []
  const injectionLines = injections.length
    ? [
        'injections:',
        ...injections.flatMap((injection) => [
          `  - name: ${yamlString(injection.name)}`,
          `    kind: ${yamlString(injection.kind)}`,
          `    target: ${yamlString(injection.target)}`,
          ...(injection.methods?.length
            ? [`    methods: [${injection.methods.map(yamlString).join(', ')}]`]
            : []),
          ...(injection.readOnly === false ? ['    readOnly: false'] : []),
        ]),
      ]
    : ['injections: []']

  return [
    '---',
    `name: ${yamlString(name)}`,
    `description: ${yamlString(description)}`,
    ...(whenToUse ? [`when_to_use: ${yamlString(whenToUse)}`] : []),
    `category: ${yamlString(category)}`,
    `version: ${yamlString(version)}`,
    `source: ${yamlString(source)}`,
    `created_by_agent_id: ${createdByAgentId || 'null'}`,
    `allowed_tools: [${allowedTools.map(yamlString).join(', ')}]`,
    `tags: [${tags.map(yamlString).join(', ')}]`,
    ...entrypointLines,
    ...resourceLines,
    ...injectionLines,
    '---',
    '',
    `# ${name}`,
    '',
    body,
    '',
  ].join('\n')
}

export async function writeLocalSkill(
  root: string,
  payload: LocalSkillPayload,
): Promise<{ path: string; root: string }> {
  const id = Math.max(0, Math.trunc(Number(payload.skillId) || 0))
  if (!id) throw new Error('Skill ID 无效')

  const directory = path.join(root, `${id}-${safeSlug(payload.name)}`)
  const skillFile = path.join(directory, 'SKILL.md')
  const metadataFile = path.join(directory, 'skill.json')

  // Updating a skill may change its name and therefore its directory.
  // Keep exactly one directory for each skill ID.
  let entries: Dirent[]
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    entries = []
  }
  const prefix = `${id}-`
  const currentName = path.basename(directory)
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue
    if (entry.name === currentName) continue
    await fs.rm(path.join(root, entry.name), {
      recursive: true,
      force: true,
    })
  }

  await fs.mkdir(directory, { recursive: true })
  await writeTextIfChanged(skillFile, buildSkillMarkdown(payload))

  // 附带文件（参考资料、模板、脚本）：写进技能目录，模型按需读取或执行。
  // 路径统一走 resolveSkillFile，拒绝绝对路径与 ../ 越界。
  const writtenFiles: string[] = [skillFile]
  for (const resource of payload.resources ?? []) {
    const target = resolveSkillFile(directory, resource.path)
    await writeTextIfChanged(target, String(resource.content ?? ''))
    writtenFiles.push(target)
  }

  const metadata = {
    ...payload,
    skill_id: id,
    local_path: skillFile,
    files: writtenFiles.map((file) => path.relative(directory, file) || path.basename(file)),
  }
  const existingMetadata = await fs
    .readFile(metadataFile, 'utf8')
    .then((content) => JSON.parse(content) as Record<string, unknown>)
    .catch(() => null)
  const stableMetadata = JSON.stringify(metadata)
  const stableExisting = existingMetadata
    ? JSON.stringify(
        Object.fromEntries(
          Object.entries(existingMetadata).filter(([key]) => key !== 'saved_at'),
        ),
      )
    : ''
  if (!existingMetadata || stableExisting !== stableMetadata) {
    await fs.writeFile(
      metadataFile,
      JSON.stringify(
        { ...metadata, saved_at: new Date().toISOString() },
        null,
        2,
      ),
      'utf8',
    )
  }
  return { path: skillFile, root }
}

export async function deleteLocalSkill(
  root: string,
  skillId: number,
): Promise<string[]> {
  const id = Math.max(0, Math.trunc(Number(skillId) || 0))
  if (!id) throw new Error('Skill ID 无效')

  let entries: Dirent[]
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const removed: string[] = []
  const prefix = `${id}-`
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue
    const target = path.join(root, entry.name)
    await fs.rm(target, { recursive: true, force: true })
    removed.push(target)
  }
  return removed
}

/**
 * 清理本地残留的技能目录。
 *
 * 后台删除技能（不是用户自己卸载）时，本地 `skills/<id>-xxx` 不会收到删除通知，
 * 文件会一直留着并被注册表当成「可用」。这里按服务端返回的技能 ID 列表做对齐，
 * 不在列表里的本地副本直接删掉。
 */
export async function pruneLocalSkills(
  root: string,
  keepSkillIds: number[],
): Promise<string[]> {
  const keep = new Set(
    (Array.isArray(keepSkillIds) ? keepSkillIds : [])
      .map((id) => Math.max(0, Math.trunc(Number(id) || 0)))
      .filter((id) => id > 0),
  )

  let entries: Dirent[]
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const removed: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const matched = /^(\d+)-/.exec(entry.name)
    if (!matched) continue
    const id = Number(matched[1])
    if (keep.has(id)) continue
    const target = path.join(root, entry.name)
    await fs.rm(target, { recursive: true, force: true })
    removed.push(target)
  }
  return removed
}
/**
 * 同步系统插件清单与工具定义。
 *
 * plugin.json 描述插件能力、权限和生命周期；tools/*.json 只声明工具，
 * 不把插件伪装成 SKILL.md。
 */
export async function syncSystemPluginSkills(
  root: string,
  plugins: SystemPluginSkillPayload[],
): Promise<{ paths: string[]; removed: string[] }> {
  const pluginsRoot = path.join(root, 'plugins')
  const toolsRoot = path.join(root, 'tools')
  await Promise.all([
    fs.mkdir(pluginsRoot, { recursive: true }),
    fs.mkdir(toolsRoot, { recursive: true }),
  ])
  const expectedPlugins = new Set<string>()
  const expectedTools = new Set<string>()
  const paths: string[] = []

  for (const plugin of plugins) {
    const key = safeSlug(String(plugin.key ?? '').trim())
    if (!key) continue
    expectedPlugins.add(key)
    const directory = path.join(pluginsRoot, key)
    const manifestFile = path.join(directory, 'plugin.json')
    const name = String(plugin.label ?? '').trim() || key
    const description =
      String(plugin.description ?? '').trim() || `系统插件：${name}`
    const tools = Array.isArray(plugin.tools)
      ? plugin.tools.map(String).filter(Boolean)
      : []
    const manifest = {
      schema: '0i0.plugin/v1',
      id: key,
      name,
      description,
      version: '1.0.0',
      source: 'system',
      enabled: true,
      tools,
      permissions: [key],
      lifecycle: {
        start: 'host-managed',
        stop: 'host-managed',
        hotReload: true,
      },
      config: {},
    }
    await writeTextIfChanged(
      manifestFile,
      `${JSON.stringify(manifest, null, 2)}\n`,
    )
    paths.push(manifestFile)

    for (const tool of tools) {
      const toolFile = path.join(toolsRoot, `${safeSlug(tool)}.json`)
      expectedTools.add(path.basename(toolFile))
      await writeTextIfChanged(
        toolFile,
        `${JSON.stringify(
          {
            schema: '0i0.tool/v1',
            name: tool,
            plugin: key,
            executor: 'client',
            managed_by: 'system-plugin',
            description: `${name}插件提供的可调用工具`,
          },
          null,
          2,
        )}\n`,
      )
      paths.push(toolFile)
    }
  }

  const removed: string[] = []
  const pluginEntries = await fs
    .readdir(pluginsRoot, { withFileTypes: true })
    .catch(() => [])
  for (const entry of pluginEntries) {
    if (
      !entry.isDirectory() ||
      expectedPlugins.has(entry.name)
    ) {
      continue
    }
    const target = path.join(pluginsRoot, entry.name)
    const manifest = await fs
      .readFile(path.join(target, 'plugin.json'), 'utf8')
      .then((content) => JSON.parse(content) as { source?: string })
      .catch(() => null)
    if (manifest?.source !== 'system') continue
    await fs.rm(target, { recursive: true, force: true })
    removed.push(target)
  }

  const toolEntries = await fs.readdir(toolsRoot, { withFileTypes: true }).catch(() => [])
  for (const entry of toolEntries) {
    if (
      !entry.isFile() ||
      !entry.name.endsWith('.json') ||
      expectedTools.has(entry.name)
    ) {
      continue
    }
    const target = path.join(toolsRoot, entry.name)
    const manifest = await fs
      .readFile(target, 'utf8')
      .then((content) => JSON.parse(content) as { managed_by?: string })
      .catch(() => null)
    if (manifest?.managed_by !== 'system-plugin') continue
    await fs.rm(target, { force: true })
    removed.push(target)
  }

  return { paths, removed }
}
