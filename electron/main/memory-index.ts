import fs from 'node:fs/promises'
import path from 'node:path'

export const MEMORY_INDEX_FILENAME = '索引.md'

const INDEX_HEADER = [
  '# 本地记忆索引',
  '',
  '| 日期 | 关键词 | 笔记标题 |',
  '| --- | --- | --- |',
]
const HEADER_READ_BYTES = 64 * 1024

/**
 * 注入模型的记忆上下文上限。
 *
 * 本地记忆索引曾经是全量注入：笔记一多（例如压测留下的 2000 条 fixture）就会
 * 变成十几万字符，每一轮对话都要重新预填充，直接把首包时间拖到十几秒。
 * 这里按「最近 N 条索引 + 每条正文限长 + 总字符上限」收口，旧笔记仍可通过
 * read_local_memory 按标题读取。
 */
const MAX_INDEX_ENTRIES = 120
/** 单条记忆正文最多注入多少字（超出只截断，不改原文件） */
const MAX_NOTE_CHARS = 1200
/**
 * 命中与闲聊两档预算。
 *
 * 记忆上下文每轮都随请求重发，直接计入后端 input 计费。闲聊轮次
 * （query 无命中）不需要 3 篇正文和 120 条索引——那是纯浪费的
 * token 开销。命中时才给完整预算，闲聊只带一小段索引。
 */
const HIT_CONTEXT_BUDGET = 6000
const IDLE_CONTEXT_BUDGET = 1600
const HIT_INDEX_ENTRIES = 60
const IDLE_INDEX_ENTRIES = 20

export interface MemoryIndexEntry {
  date: string
  keywords: string
  title: string
}

export interface IndexedMemoryNote {
  id: string
  title: string
  content: string
  tags: string[]
  agentId: number | null
  agentName: string
  createdAt: string
  updatedAt: string
  filePath: string
}

export interface MemoryContextSnapshot {
  indexPath: string
  index: string
  recentNotes: IndexedMemoryNote[]
  prompt: string
}

function normalizeTags(value: string | undefined): string[] {
  return String(value ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function parseFrontmatter(raw: string): {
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

function cleanCell(value: string): string {
  return String(value ?? '')
    .replace(/\|/g, '｜')
    .replace(/\r?\n/g, ' ')
    .trim()
}

export function parseMemoryIndex(raw: string): MemoryIndexEntry[] {
  const entries: MemoryIndexEntry[] = []
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((cell) => cell.trim())
    if (cells.length < 3) continue
    if (/^[-: ]+$/.test(cells[0])) continue
    if (cells[0] === '日期' && cells[2] === '笔记标题') continue
    entries.push({
      date: cells[0],
      keywords: cells[1],
      title: cells[2],
    })
  }
  return entries
}

export function serializeMemoryIndex(entries: MemoryIndexEntry[]): string {
  return [
    ...INDEX_HEADER,
    ...entries.map((entry) =>
      `| ${cleanCell(entry.date)} | ${cleanCell(entry.keywords)} | ${cleanCell(entry.title)} |`,
    ),
    '',
  ].join('\n')
}

export function memoryIndexPath(root: string): string {
  return path.join(root, MEMORY_INDEX_FILENAME)
}

async function walkMarkdown(
  root: string,
  current = root,
  out: string[] = [],
): Promise<string[]> {
  let entries: Array<{
    name: string
    isDirectory: () => boolean
    isFile: () => boolean
  }>
  try {
    entries = await fs.readdir(current, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (out.length >= 5000) return out
    if (entry.name.startsWith('.')) continue
    const full = path.join(current, entry.name)
    if (entry.isDirectory()) {
      await walkMarkdown(root, full, out)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(full)
    }
  }
  return out
}

export async function listMemoryNoteFiles(root: string): Promise<string[]> {
  const indexPath = memoryIndexPath(root)
  return (await walkMarkdown(root))
    .filter((file) => path.resolve(file) !== path.resolve(indexPath))
    .sort((left, right) => left.localeCompare(right))
}

async function readHeader(file: string): Promise<{
  rawHeader: string
  data: Record<string, string>
  bodyHeader: string
}> {
  const handle = await fs.open(file, 'r')
  try {
    const buffer = Buffer.alloc(HEADER_READ_BYTES)
    const { bytesRead } = await handle.read(
      buffer,
      0,
      HEADER_READ_BYTES,
      0,
    )
    const rawHeader = buffer.subarray(0, bytesRead).toString('utf8')
    const parsed = parseFrontmatter(rawHeader)
    return {
      rawHeader,
      data: parsed.data,
      bodyHeader: parsed.body,
    }
  } finally {
    await handle.close()
  }
}

async function noteDescriptor(
  root: string,
  file: string,
): Promise<IndexedMemoryNote> {
  const header = await readHeader(file)
  const stat = await fs.stat(file)
  const heading = /^#\s+(.+)$/m.exec(header.bodyHeader)
  const agentId = Number(header.data.agent_id)
  return {
    id: path.relative(root, file).split(path.sep).join('/'),
    title:
      header.data.title ||
      heading?.[1]?.trim() ||
      path.basename(file, '.md'),
    content: '',
    tags: normalizeTags(header.data.tags),
    agentId: Number.isFinite(agentId) && agentId > 0 ? agentId : null,
    agentName: header.data.agent_name || '本地',
    createdAt: header.data.created || stat.birthtime.toISOString(),
    updatedAt: header.data.updated || stat.mtime.toISOString(),
    filePath: file,
  }
}

async function readFullNote(
  root: string,
  file: string,
): Promise<IndexedMemoryNote> {
  const note = await noteDescriptor(root, file)
  const raw = await fs.readFile(file, 'utf8')
  const { body } = parseFrontmatter(raw)
  return {
    ...note,
    content: body.replace(/^#\s+.+\r?\n?/m, '').trim(),
  }
}

function indexEntryForNote(note: IndexedMemoryNote): MemoryIndexEntry {
  return {
    date: note.createdAt.slice(0, 10),
    keywords: note.tags.join('、') || '未分类',
    title: note.title,
  }
}

async function writeIndex(
  root: string,
  entries: MemoryIndexEntry[],
): Promise<string> {
  await fs.mkdir(root, { recursive: true })
  const content = serializeMemoryIndex(entries)
  await fs.writeFile(memoryIndexPath(root), content, 'utf8')
  return content
}

/**
 * 索引缺失时从各笔记的 frontmatter/标题区重建。
 * 这里只读取每个文件头，不把历史正文装入上下文。
 */
export async function ensureMemoryIndex(root: string): Promise<string> {
  const indexPath = memoryIndexPath(root)
  try {
    const existing = await fs.readFile(indexPath, 'utf8')
    if (existing.includes('| 日期 | 关键词 | 笔记标题 |')) return existing
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const entries: MemoryIndexEntry[] = []
  for (const file of await listMemoryNoteFiles(root)) {
    try {
      entries.push(indexEntryForNote(await noteDescriptor(root, file)))
    } catch {
      // 单篇损坏不影响其余索引项。
    }
  }
  entries.sort((left, right) => left.date.localeCompare(right.date))
  return writeIndex(root, entries)
}

export async function upsertMemoryIndexEntry(
  root: string,
  note: IndexedMemoryNote,
  previousTitle?: string,
): Promise<string> {
  const current = parseMemoryIndex(await ensureMemoryIndex(root))
  const entry = indexEntryForNote(note)
  const entries = current.filter(
    (item) =>
      item.title !== entry.title &&
      (!previousTitle || item.title !== previousTitle),
  )
  entries.push(entry)
  return writeIndex(root, entries)
}

export async function removeMemoryIndexEntry(
  root: string,
  title: string,
): Promise<string> {
  const current = parseMemoryIndex(await ensureMemoryIndex(root))
  return writeIndex(
    root,
    current.filter((entry) => entry.title !== title),
  )
}

function formatRecentNote(note: IndexedMemoryNote): string {
  const content =
    note.content.length > MAX_NOTE_CHARS
      ? `${note.content.slice(0, MAX_NOTE_CHARS)}\n…（正文已截断）`
      : note.content
  return [
    `### ${note.title}`,
    `日期：${note.createdAt.slice(0, 10)}`,
    `关键词：${note.tags.join('、') || '未分类'}`,
    '',
    content,
  ].join('\n')
}

function isFixtureToken(value: string): boolean {
  return /(^|[、,，\s])fixture($|[、,，\s])/i.test(value)
}

/** 把用户这句话拆成检索词：英文/数字按词，中文按二元组 */
export function tokenizeMemoryQuery(query: string): string[] {
  const text = String(query ?? '').toLowerCase()
  const tokens = new Set<string>()
  for (const word of text.match(/[a-z0-9]{2,}/g) ?? []) {
    tokens.add(word)
  }
  for (const chunk of text.match(/[\u4e00-\u9fff]{2,}/g) ?? []) {
    for (let index = 0; index < chunk.length - 1; index += 1) {
      tokens.add(chunk.slice(index, index + 2))
    }
  }
  return [...tokens].slice(0, 32)
}

function textMatchesTokens(text: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false
  const haystack = text.toLowerCase()
  return tokens.some((token) => haystack.includes(token))
}

/**
 * 只保留最近/最相关的索引行，并标注被省略的条数。
 * 索引本身按日期升序写入，所以末尾就是最近的记录。
 *
 * `fixture` 标签的数据是界面/压测用的测试记忆（文件自身也标注了
 * `source: 0i0-fixture`），不应该进入模型上下文：它们既有几千条会撑爆 prompt，
 * 又会把不存在的「测试经历」当成用户记忆喂给角色。
 */
export function limitMemoryIndex(
  index: string,
  queryTokens: string[] = [],
  maxEntries: number = MAX_INDEX_ENTRIES,
): {
  block: string
  total: number
  shown: number
} {
  const entries = parseMemoryIndex(index).filter(
    (entry) => !isFixtureToken(entry.keywords),
  )

  // 命中当前问题的条目优先，其余用最近的记录补足；输出仍按时间顺序。
  const ranked = entries.map((entry, order) => ({
    entry,
    order,
    hit: textMatchesTokens(
      `${entry.title} ${entry.keywords}`,
      queryTokens,
    ),
  }))
  ranked.sort(
    (left, right) =>
      Number(right.hit) - Number(left.hit) || right.order - left.order,
  )
  const picked = ranked.slice(0, maxEntries).map((item) => item.entry)
  // 恢复原始顺序（索引按日期升序），模型阅读时更自然
  const shown = entries.filter((entry) => picked.includes(entry))

  return {
    block:
      shown.length > 0
        ? serializeMemoryIndex(shown).trim()
        : '（暂无真实记忆）',
    total: entries.length,
    shown: shown.length,
  }
}

/**
 * 每轮只注入「与当前问题最相关」的记忆正文，再加一段按相关度排序的索引。
 * 其余笔记仅参与 stat 排序，不读取正文。
 */
export async function buildMemoryContext(
  root: string,
  limit = 3,
  query = '',
): Promise<MemoryContextSnapshot> {
  const index = await ensureMemoryIndex(root)
  const queryTokens = tokenizeMemoryQuery(query)
  const files = await listMemoryNoteFiles(root)
  const ranked = await Promise.all(
    files.map(async (file) => ({
      file,
      mtime: (await fs.stat(file)).mtimeMs,
    })),
  )
  ranked.sort((left, right) => right.mtime - left.mtime)

  const candidates: IndexedMemoryNote[] = []
  // 跳过 fixture 记忆；最多检查 60 篇，避免为了凑正文去读几千个测试文件。
  for (const item of ranked.slice(0, Math.min(ranked.length, 60))) {
    if (candidates.length >= 60) break
    try {
      const note = await readFullNote(root, item.file)
      if (note.tags.some((tag) => isFixtureToken(tag))) continue
      candidates.push(note)
    } catch {
      // 单篇损坏时继续读取其他记录。
    }
  }

  const scoredNotes = candidates.map((note) => ({
    note,
    hit: textMatchesTokens(
      `${note.title} ${note.tags.join(' ')} ${note.content.slice(0, 2000)}`,
      queryTokens,
    ),
  }))
  const hasHits = scoredNotes.some((item) => item.hit)
  // 两档注入：命中（本对话与记忆相关）给完整预算；闲聊只带一小段索引，
  // 正文本轮不注入（模型可按 read_local_memory 规则按需读取）
  const contextBudget = hasHits ? HIT_CONTEXT_BUDGET : IDLE_CONTEXT_BUDGET
  const indexEntries = hasHits ? HIT_INDEX_ENTRIES : IDLE_INDEX_ENTRIES
  const recentNotes = (hasHits
    ? scoredNotes.filter((item) => item.hit)
    : scoredNotes
  )
    .slice(0, Math.max(0, limit))
    .map((item) => item.note)

  const limited = limitMemoryIndex(index, queryTokens, indexEntries)
  const omitted = Math.max(0, limited.total - limited.shown)
  const indexNote =
    omitted > 0
      ? `索引共 ${limited.total} 条，为控制上下文只列出最近 ${limited.shown} 条；` +
        '更早的笔记仍然存在，需要时用 read_local_memory 按标题读取。'
      : ''

  const prompt = [
    '【本地记忆索引】',
    indexNote,
    limited.block,
    '',
    ...(recentNotes.length
      ? ['【相关记忆正文】', recentNotes.map(formatRecentNote).join('\n\n')]
      : ['【记忆正文】', '（本轮无命中，未注入正文；需要时按标题调用 read_local_memory）']),
    '',
    '【本地记忆读取规则】',
    '索引中未列出的正文本轮没有加载。',
    '需要旧记忆时调用 read_local_memory，并用索引里的“笔记标题”作为 title。',
  ]
    .filter((line) => line !== '')
    .join('\n')

  const bounded =
    prompt.length > contextBudget
      ? `${prompt.slice(0, contextBudget)}\n…（本地记忆上下文过长，已截断）`
      : prompt

  return {
    indexPath: memoryIndexPath(root),
    index,
    recentNotes,
    prompt: bounded,
  }
}

export async function readMemoryByTitle(
  root: string,
  title: string,
): Promise<IndexedMemoryNote | null> {
  const target = String(title ?? '').trim()
  if (!target) return null

  const matches: Array<{ file: string; mtime: number }> = []
  for (const file of await listMemoryNoteFiles(root)) {
    try {
      const note = await noteDescriptor(root, file)
      if (note.title.trim() === target) {
        matches.push({ file, mtime: (await fs.stat(file)).mtimeMs })
      }
    } catch {
      // 忽略损坏条目。
    }
  }
  matches.sort((left, right) => right.mtime - left.mtime)
  return matches[0] ? readFullNote(root, matches[0].file) : null
}
