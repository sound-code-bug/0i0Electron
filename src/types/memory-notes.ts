/** 本地记忆笔记（Obsidian / Basic Memory 兼容的 Markdown） */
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
  observations: string[]
  /** Markdown 中的 `[[...]]` 关系 */
  relations: MemoryRelation[]
  agentId: number | null
  agentName: string
  /** 记忆重要度 1–5，决定星图里的颜色与大小 */
  importance: number
  createdAt: string
  updatedAt: string
  /** 绝对路径 */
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
  /** 固定相对路径；提供时更新同一篇笔记 */
  localId?: string
  memoryKey?: string
  relatedTo?: string[]
}

export interface LocalMemoryContext {
  indexPath: string
  index: string
  recentNotes: LocalMemoryNote[]
  prompt: string
}

export type MemoryNotesResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string }

export interface MemoryNotesApi {
  list(): Promise<MemoryNotesResult<LocalMemoryNote[]>>
  save(
    input: SaveLocalMemoryInput,
  ): Promise<MemoryNotesResult<LocalMemoryNote>>
  context(query?: string): Promise<MemoryNotesResult<LocalMemoryContext>>
  readByTitle(
    title: string,
  ): Promise<MemoryNotesResult<LocalMemoryNote | null>>
  remove(id: string): Promise<MemoryNotesResult<{ removed: boolean }>>
  /** 清空本地记忆库，返回删掉的笔记数 */
  clear(): Promise<MemoryNotesResult<{ removed: number }>>
  openVault(): Promise<{ ok: boolean; error?: string }>
}
