import fs from 'node:fs/promises'
import path from 'node:path'
import { app, ipcMain, shell } from 'electron'
import {
  buildMemoryContext,
  ensureMemoryIndex,
  listMemoryNoteFiles,
  memoryIndexPath,
  readMemoryByTitle,
  removeMemoryIndexEntry,
  upsertMemoryIndexEntry,
  type MemoryContextSnapshot,
} from './memory-index'

/**
 * 本地记忆（Obsidian / Basic Memory 兼容）。
 *
 * 约定：vault 里每篇 `.md` 就是一条记忆，frontmatter 使用 Basic Memory 认得的字段
 * （title / type / tags），额外带 agent_id、agent_name 方便按角色归组。
 * 根目录 `索引.md` 每行记录一条记忆的日期、关键词和标题；对话上下文只带
 * 索引与最近三条正文，其余正文通过 read_local_memory 按标题加载。
 * 这样这份笔记既能在 Obsidian 里直接看，也能被 basic-memory 索引成知识图谱。
 */

/** 构建上下文要遍历整个 vault（笔记多时是纯 IO），短时间内复用同一份结果。 */
const MEMORY_CONTEXT_CACHE_MS = 10_000
let memoryContextCache: {
  root: string
  at: number
  data: MemoryContextSnapshot
  query: string
} | null = null

function invalidateMemoryContextCache(): void {
  memoryContextCache = null
}

async function cachedMemoryContext(
  root: string,
  limit: number,
  query = '',
): Promise<MemoryContextSnapshot> {
  const now = Date.now()
  if (
    memoryContextCache &&
    memoryContextCache.root === root &&
    memoryContextCache.query === query &&
    now - memoryContextCache.at < MEMORY_CONTEXT_CACHE_MS
  ) {
    return memoryContextCache.data
  }
  const data = await buildMemoryContext(root, limit, query)
  memoryContextCache = { root, at: now, data, query }
  return data
}

export interface LocalMemoryNote {
  /** 相对 vault 的路径，作为稳定 id */
  id: string
  title: string
  content: string
  tags: string[]
  /** Basic Memory 的稳定引用名 */
  permalink?: string
  noteType?: string
  /** 结构化记忆键，例如 relationship_state */
  memoryKey?: string
  /** `- [preference] ...` 形式的 Basic Memory observation */
  observations: string[]
  /** `- related_to [[另一篇记忆]]` 形式的显式关系 */
  relations: MemoryRelation[]
  agentId: number | null
  agentName: string
  /** 记忆重要度 1–5，决定星图里的颜色与大小 */
  importance: number
  createdAt: string
  updatedAt: string
  /** 绝对路径，便于「在 Obsidian 中打开」 */
  filePath: string
}

export interface MemoryRelation {
  type: string
  target: string
}

export interface SaveLocalMemoryInput {
  title: string
  content: string
  tags?: string[]
  agentId?: number | null
  agentName?: string
  importance?: number
  /** 固定相对路径；提供时更新同一篇笔记而不是新建 */
  localId?: string
  memoryKey?: string
  /** 写入 Basic Memory 可识别的 `[[...]]` 关系 */
  relatedTo?: string[]
}

/** vault 根目录：可用 OI0_MEMORY_VAULT 覆盖，默认放在「文档/0i0-memory」 */
export function memoryVaultRoot(): string {
  const custom = (process.env.OI0_MEMORY_VAULT ?? '').trim()
  if (custom) return path.resolve(custom)
  return path.join(app.getPath('documents'), '0i0-memory')
}

function slugify(input: string): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || `memory-${Date.now()}`
}

function normalizeTags(tags: unknown): string[] {
  if (Array.isArray(tags)) {
    return tags.map((tag) => String(tag).trim()).filter(Boolean)
  }
  if (typeof tags === 'string' && tags.trim()) {
    return tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
  }
  return []
}

/** 极简 frontmatter 解析：只认 `---` 包起来的 `key: value` 行 */
export function parseFrontmatter(raw: string): {
  data: Record<string, string>
  body: string
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  if (!match) return { data: {}, body: raw }
  const data: Record<string, string> = {}
  let listKey = ''
  for (const line of match[1].split(/\r?\n/)) {
    const listItem = /^\s+-\s+(.+)$/.exec(line)
    if (listItem && listKey) {
      const current = data[listKey]
      const value = listItem[1].replace(/^["']|["']$/g, '').trim()
      data[listKey] = current ? `${current}, ${value}` : value
      continue
    }
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim())
    if (!pair) continue
    data[pair[1]] = pair[2].replace(/^["']|["']$/g, '').trim()
    listKey = data[pair[1]] ? '' : pair[1]
  }
  return { data, body: raw.slice(match[0].length) }
}

function extractBasicMemoryMetadata(body: string): {
  observations: string[]
  relations: MemoryRelation[]
} {
  const observations: string[] = []
  const relations: MemoryRelation[] = []
  const seen = new Set<string>()

  for (const line of body.split(/\r?\n/)) {
    const observation = /^\s*-\s+\[([^\]]+)\]\s+(.+)$/.exec(line)
    if (observation) observations.push(observation[2].trim())

    const bullet = /^\s*[-*]\s+([A-Za-z0-9_-]+)\s+/.exec(line)
    for (const match of line.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g)) {
      const target = match[1].trim()
      if (!target) continue
      const type = bullet?.[1] || 'links_to'
      const key = `${type}:${target}`.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      relations.push({ type, target })
    }
  }

  return { observations, relations }
}

function serializeNote(input: {
  title: string
  content: string
  tags: string[]
  agentId: number | null
  agentName: string
  importance: number
  memoryKey?: string
  relatedTo: string[]
  createdAt: string
  updatedAt: string
}): string {
  const tags = input.tags.length ? `[${input.tags.join(', ')}]` : '[]'
  return [
    '---',
    `title: "${input.title.replace(/"/g, '\\"')}"`,
    'type: memory',
    `permalink: ${slugify(input.title)}`,
    `tags: ${tags}`,
    `agent_id: ${input.agentId ?? ''}`,
    `agent_name: "${input.agentName.replace(/"/g, '\\"')}"`,
    `importance: ${input.importance}`,
    ...(input.memoryKey ? [`memory_key: ${input.memoryKey}`] : []),
    'source: 0i0',
    `created: ${input.createdAt}`,
    `updated: ${input.updatedAt}`,
    '---',
    '',
    `# ${input.title}`,
    '',
    input.content.trim(),
    ...(input.relatedTo.length
      ? [
          '',
          '## Relations',
          '',
          ...input.relatedTo.map(
            (target) => `- related_to [[${target.replace(/[\[\]]/g, '').trim()}]]`,
          ),
        ]
      : []),
    '',
  ].join('\n')
}

export async function listLocalMemoryNotes(): Promise<LocalMemoryNote[]> {
  const root = memoryVaultRoot()
  await ensureMemoryIndex(root)
  const files = await listMemoryNoteFiles(root)
  const notes: LocalMemoryNote[] = []
  for (const file of files) {
    try {
      const raw = await fs.readFile(file, 'utf8')
      const { data, body } = parseFrontmatter(raw)
      const stat = await fs.stat(file)
      const relative = path.relative(root, file).split(path.sep).join('/')
      const agentId = Number(data.agent_id)
      const heading = /^#\s+(.+)$/m.exec(body)
      const metadata = extractBasicMemoryMetadata(body)
      notes.push({
        id: relative,
        title: data.title || heading?.[1]?.trim() || path.basename(file, '.md'),
        content: body.replace(/^#\s+.+\r?\n?/m, '').trim(),
        tags: normalizeTags(data.tags?.replace(/^\[|\]$/g, '')),
        permalink: data.permalink || undefined,
        noteType: data.type || 'note',
        memoryKey: data.memory_key || undefined,
        observations: metadata.observations,
        relations: metadata.relations,
        agentId: Number.isFinite(agentId) && agentId > 0 ? agentId : null,
        agentName: data.agent_name || '本地',
        importance: Math.min(5, Math.max(1, Number(data.importance) || 3)),
        createdAt: data.created || stat.birthtime.toISOString(),
        updatedAt: data.updated || stat.mtime.toISOString(),
        filePath: file,
      })
    } catch {
      // 单篇读取失败不影响其它笔记
    }
  }
  return notes.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
}

export async function saveLocalMemoryNote(
  input: SaveLocalMemoryInput,
): Promise<LocalMemoryNote> {
  const root = memoryVaultRoot()
  const title = (input.title || '').trim() || '未命名记忆'
  const agentId =
    typeof input.agentId === 'number' && input.agentId > 0 ? input.agentId : null
  const dir = path.join(root, agentId ? String(agentId) : 'shared')
  await fs.mkdir(dir, { recursive: true })

  const importance = Math.min(5, Math.max(1, Math.round(input.importance ?? 3)))
  const requestedLocalId = String(input.localId ?? '').trim()
  const file = requestedLocalId
    ? path.resolve(root, requestedLocalId)
    : path.join(dir, `${slugify(title)}-${Date.now()}.md`)
  if (
    requestedLocalId &&
    (!file.startsWith(path.resolve(root) + path.sep) ||
      !file.toLowerCase().endsWith('.md'))
  ) {
    throw new Error('本地记忆路径无效')
  }
  await fs.mkdir(path.dirname(file), { recursive: true })
  const now = new Date().toISOString()
  let createdAt = now
  let previousTitle = ''
  if (requestedLocalId) {
    try {
      const existing = parseFrontmatter(await fs.readFile(file, 'utf8'))
      createdAt = existing.data.created || now
      previousTitle = existing.data.title || ''
    } catch {
      // 文件不存在时按首次创建处理
    }
  }
  const content = serializeNote({
    title,
    content: input.content ?? '',
    tags: normalizeTags(input.tags),
    agentId,
    agentName: input.agentName ?? '',
    importance,
    memoryKey: input.memoryKey,
    relatedTo: (input.relatedTo ?? []).map((target) => target.trim()).filter(Boolean),
    createdAt,
    updatedAt: now,
  })
  await fs.writeFile(file, content, 'utf8')
  const saved: LocalMemoryNote = {
    id: path.relative(root, file).split(path.sep).join('/'),
    title,
    content: (input.content ?? '').trim(),
    tags: normalizeTags(input.tags),
    permalink: slugify(title),
    noteType: 'memory',
    memoryKey: input.memoryKey,
    observations: [],
    relations: (input.relatedTo ?? [])
      .map((target) => target.trim())
      .filter(Boolean)
      .map((target) => ({ type: 'related_to', target })),
    agentId,
    agentName: input.agentName ?? '',
    importance,
    createdAt,
    updatedAt: now,
    filePath: file,
  }
  await upsertMemoryIndexEntry(
    root,
    {
      id: saved.id,
      title: saved.title,
      content: saved.content,
      tags: saved.tags,
      agentId: saved.agentId,
      agentName: saved.agentName,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
      filePath: saved.filePath,
    },
    previousTitle,
  )
  return saved
}

export async function removeLocalMemoryNote(id: string): Promise<boolean> {
  const root = memoryVaultRoot()
  const target = path.resolve(root, id)
  // 防止 ../ 跳出 vault
  if (!target.startsWith(path.resolve(root) + path.sep)) return false
  if (target === path.resolve(memoryIndexPath(root))) return false
  let previousTitle = ''
  try {
    const existing = parseFrontmatter(await fs.readFile(target, 'utf8')).data
    previousTitle = existing.title || ''
  } catch {
    return false
  }
  try {
    await fs.unlink(target)
    if (previousTitle) {
      await removeMemoryIndexEntry(root, previousTitle)
    }
    return true
  } catch {
    return false
  }
}

/**
 * 清空本地记忆库。
 *
 * 只删 vault 里的记忆笔记（.md，索引除外），不动用户自己放进去的其它文件；
 * 删完重建索引，避免留下指向已删笔记的条目。
 */
export async function clearLocalMemoryNotes(): Promise<number> {
  const root = memoryVaultRoot()
  const files = await listMemoryNoteFiles(root)
  let removed = 0
  for (const file of files) {
    try {
      await fs.unlink(file)
      removed += 1
    } catch {
      // 单篇删除失败不阻断整体清理
    }
  }
  try {
    await fs.unlink(memoryIndexPath(root))
  } catch {
    // 索引不存在时忽略
  }
  try {
    await ensureMemoryIndex(root)
  } catch {
    // 索引重建失败不影响清理结果
  }
  invalidateMemoryContextCache()
  return removed
}

export function registerMemoryNoteHandlers(): void {
  ipcMain.handle('memory-notes:list', async () => {
    try {
      return { ok: true, data: await listLocalMemoryNotes() }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:save', async (_event, input: SaveLocalMemoryInput) => {
    try {
      const note = await saveLocalMemoryNote(input)
      invalidateMemoryContextCache()
      return { ok: true, data: note }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:clear', async () => {
    try {
      const removed = await clearLocalMemoryNotes()
      return { ok: true, data: { removed } }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:remove', async (_event, id: string) => {
    try {
      const removed = await removeLocalMemoryNote(id)
      if (removed) invalidateMemoryContextCache()
      return { ok: true, data: { removed } }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:context', async (_event, query?: string) => {
    try {
      return {
        ok: true,
        data: await cachedMemoryContext(
          memoryVaultRoot(),
          3,
          typeof query === 'string' ? query : '',
        ),
      }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:read-by-title', async (_event, title: string) => {
    try {
      return {
        ok: true,
        data: await readMemoryByTitle(memoryVaultRoot(), title),
      }
    } catch (error) {
      return { ok: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('memory-notes:open-vault', async () => {
    const root = memoryVaultRoot()
    await fs.mkdir(root, { recursive: true }).catch(() => undefined)
    await ensureMemoryIndex(root).catch(() => undefined)
    const error = await shell.openPath(root)
    return error ? { ok: false, error } : { ok: true }
  })
}
