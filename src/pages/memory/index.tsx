import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronDown,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import {
  deleteAgentMemory,
  getAgentMemories,
  type AgentMemoryItem,
} from '@/services/api/client-settings'
import { getAgents, type Agent } from '@/services/api/client-characters'
import { message } from '@/components/ui/message'
import type { LocalMemoryNote, MemoryRelation } from '@/types/memory-notes'
import { attachUrl } from '@/utils/attach'
import { useTheme } from '@/contexts/ThemeContext'
import MemoryNebula, {
  type NebulaConnection,
  type NebulaStar,
  type NebulaViewMode,
} from './MemoryNebula3D'

const CATEGORY_LABELS: Record<string, string> = {
  preference: '偏好',
  knowledge: '知识',
  relationship: '关系成长',
  event: '事件',
  goal: '目标',
  identity: '身份',
}

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? (category || '记忆')
}

/** 记忆状态配色：颜色代表轻重，而不是分类 */
export function importanceColor(importance: number): string {
  if (importance >= 5) return '#fb7185'
  if (importance >= 4) return '#f59e0b'
  if (importance >= 3) return '#a78bfa'
  return '#38bdf8'
}

type MemorySource = 'cloud' | 'local'
type MemoryNode = AgentMemoryItem & {
  source: MemorySource
  notePath?: string
  noteTitle?: string
  permalink?: string
  observations?: string[]
  relations?: MemoryRelation[]
}

type SourceFilter = 'all' | MemorySource

function toLocalMemoryNode(note: LocalMemoryNote): MemoryNode {
  const content = (note.content || note.title).replace(
    /\n?<!--\s*0i0-persona-state:[\s\S]*?-->/i,
    '',
  ).trim()
  return {
    id: `local:${note.id}`,
    agentId: note.agentId ?? 0,
    agentName: note.agentName || '本地',
    category: note.tags[0] ?? 'knowledge',
    content,
    importance: note.importance ?? 3,
    lastUsedAt: note.updatedAt,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    source: 'local',
    notePath: note.filePath,
    noteTitle: note.title,
    permalink: note.permalink,
    memoryKey: note.memoryKey,
    observations: note.observations,
    relations: note.relations,
  }
}

function localMemoriesChanged(current: MemoryNode[], next: MemoryNode[]): boolean {
  if (current.length !== next.length) return true
  return current.some((memory, index) => {
    const candidate = next[index]
    return (
      memory.id !== candidate.id ||
      memory.updatedAt !== candidate.updatedAt ||
      memory.importance !== candidate.importance ||
      memory.content !== candidate.content
    )
  })
}

function noteReferenceKey(value: string): string {
  return value
    .trim()
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .replace(/^local:/i, '')
    .toLowerCase()
}

function noteReferenceKeys(note: {
  id: string
  noteTitle?: string
  permalink?: string
}): string[] {
  const relative = noteReferenceKey(note.id)
  const basename = relative.split('/').pop() ?? relative
  return [
    relative,
    basename,
    note.noteTitle ?? '',
    note.permalink ?? '',
  ]
    .map(noteReferenceKey)
    .filter(Boolean)
}

function formatTime(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`
}

/** 时间线里一行记忆的标题：优先笔记标题，其次分类名（正文单独作为摘要展示） */
function memoryTitle(memory: MemoryNode): string {
  const title = memory.noteTitle?.trim()
  if (title) return title.length > 36 ? `${title.slice(0, 36)}…` : title
  return categoryLabel(memory.category)
}

function memoryExcerpt(memory: MemoryNode, limit = 90): string {
  const text = memory.content.replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

interface AgentEntry {
  id: number
  name: string
  avatar?: string
  count: number
}

/** StrictMode 会把 effect 跑两次，后端对并发有「请勿重复提交」保护 */
let memoryRequest: Promise<Awaited<ReturnType<typeof getAgentMemories>>> | null = null

const MEMORY_PAGE_SIZE = 500
/** 记忆海最多渲染的数量：再多就只影响性能，不再增加信息量 */
const MEMORY_MAX_TOTAL = 6000

/**
 * 拉全量记忆。
 *
 * 之前只取第一页 500 条，角色记忆上千时「记忆海」里其实少了一大半；
 * 这里按 total 继续翻页，直到取完或达到上限，保证页面上是 agent 记住的全部内容。
 */
async function fetchAllAgentMemories() {
  const first = await getAgentMemories({ page: 1, pageSize: MEMORY_PAGE_SIZE })
  if (first?.status !== 200 || !first.data) return first

  const items = [...(first.data.items ?? [])]
  const total = Math.min(
    Math.max(Number(first.data.total ?? items.length), items.length),
    MEMORY_MAX_TOTAL,
  )
  const pages = Math.ceil(total / MEMORY_PAGE_SIZE)

  for (let page = 2; page <= pages; page += 1) {
    const next = await getAgentMemories({
      page,
      pageSize: MEMORY_PAGE_SIZE,
    })
    if (next?.status !== 200) break
    const batch = next.data?.items ?? []
    if (batch.length === 0) break
    items.push(...batch)
    if (items.length >= MEMORY_MAX_TOTAL) break
  }

  return {
    ...first,
    data: { ...first.data, items: items.slice(0, MEMORY_MAX_TOTAL), total: items.length },
  }
}

function loadAgentMemoriesOnce() {
  if (!memoryRequest) {
    memoryRequest = fetchAllAgentMemories().catch((error) => {
      memoryRequest = null
      throw error
    })
  }
  return memoryRequest
}

export default function MemoryPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const initialAgentId = Number(searchParams.get('agent') ?? 0) || 0

  const [memories, setMemories] = useState<MemoryNode[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeAgentId, setActiveAgentId] = useState<number>(initialAgentId)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [chainOpen, setChainOpen] = useState(false)
  // 换一颗星时收起记忆链，卡片默认保持精简。
  useEffect(() => {
    setChainOpen(false)
  }, [selectedId])
  const [deleting, setDeleting] = useState(false)
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [localAvailable, setLocalAvailable] = useState(false)
  const { theme: appTheme } = useTheme()
  // 星图皮肤跟随应用主题：浅色界面里不再出现一块突兀的黑色画布。
  const starTheme = appTheme === 'dark' ? 'dark' : 'light'
  const viewMode: NebulaViewMode = 'multi'
  const [moreOpen, setMoreOpen] = useState(false)
  const [selectedConnection, setSelectedConnection] =
    useState<NebulaConnection | null>(null)
  const [refreshingLocal, setRefreshingLocal] = useState(false)
  const localRequestRef = useRef<Promise<void> | null>(null)

  const logicalMemories = useMemo(() => {
    const cloudRelationshipKeys = new Set(
      memories
        .filter(
          (memory) =>
            memory.source === 'cloud' &&
            memory.memoryKey === 'relationship_state',
        )
        .map((memory) => `${memory.agentId}:${memory.memoryKey}`),
    )
    return memories.filter(
      (memory) =>
        !(
          memory.source === 'local' &&
          memory.memoryKey === 'relationship_state' &&
          cloudRelationshipKeys.has(`${memory.agentId}:${memory.memoryKey}`)
        ),
    )
  }, [memories])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [memoryRes, agentRes] = await Promise.allSettled([
          loadAgentMemoriesOnce(),
          getAgents({ page: 1, pageSize: 100 }),
        ])
        if (!alive) return
        if (memoryRes.status === 'fulfilled') {
          const payload = memoryRes.value
          const list = payload?.data?.items
          if (payload?.status !== 200) {
            setError(`记忆接口：${payload?.status ?? '?'} ${payload?.info ?? ''}`.trim())
          } else {
            setMemories((current) => [
              ...(Array.isArray(list) ? list : []).map((item) => ({
                ...item,
                source: 'cloud' as const,
              })),
              ...current.filter((item) => item.source === 'local'),
            ])
          }
        } else {
          setError(
            `记忆加载失败：${(memoryRes.reason as Error)?.message ?? '网络错误'}`,
          )
        }
        if (agentRes.status === 'fulfilled') {
          setAgents((agentRes.value?.data?.data ?? []) as Agent[])
        }
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const reloadLocalMemories = useCallback(async () => {
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api) return
    if (localRequestRef.current) return localRequestRef.current

    const request = (async () => {
      setLocalAvailable(true)
      setRefreshingLocal(true)
      try {
        const result = await api.list()
        if (result.ok) {
          setMemories((current) => {
            const currentLocal = current.filter((item) => item.source === 'local')
            const nextLocal = result.data.map(toLocalMemoryNode)
            if (!localMemoriesChanged(currentLocal, nextLocal)) return current
            return [
              ...current.filter((item) => item.source !== 'local'),
              ...nextLocal,
            ]
          })
        }
      } catch {
        // 本地记忆失败时保留云端结果
      } finally {
        setRefreshingLocal(false)
        localRequestRef.current = null
      }
    })()
    localRequestRef.current = request
    return request
  }, [])

  // 本地记忆只在进入页面和手动点击刷新时读取，避免窗口焦点变化反复重建布局。
  useEffect(() => {
    void reloadLocalMemories()
  }, [reloadLocalMemories])

  const entries = useMemo<AgentEntry[]>(() => {
    const byId = new Map<number, AgentEntry>()
    for (const agent of agents) {
      byId.set(agent.id, {
        id: agent.id,
        name: agent.name,
        avatar: agent.avatar || agent.image || agent.cover,
        count: 0,
      })
    }
    for (const memory of logicalMemories) {
      const id = Number(memory.agentId) || 0
      const current = byId.get(id)
      if (current) {
        current.count += 1
      } else {
        byId.set(id, { id, name: memory.agentName || '角色', count: 1 })
      }
    }
    return Array.from(byId.values())
      .filter((entry) => entry.count > 0)
      .sort((left, right) => right.count - left.count)
  }, [agents, logicalMemories])

  useEffect(() => {
    if (entries.length === 0) return
    if (entries.some((entry) => entry.id === activeAgentId)) return
    setActiveAgentId(entries[0].id)
  }, [entries, activeAgentId])

  const activeEntry = entries.find((entry) => entry.id === activeAgentId)
  const activeMemories = useMemo(
    () =>
      logicalMemories
        .filter((memory) => Number(memory.agentId) === activeAgentId)
        .filter((memory) => sourceFilter === 'all' || memory.source === sourceFilter),
    [logicalMemories, activeAgentId, sourceFilter],
  )
  const selected =
    activeMemories.find((memory) => memory.id === selectedId) ?? null
  const selectedRelation = useMemo(() => {
    if (!selectedConnection) return null
    return {
      from:
        activeMemories.find(
          (memory) => memory.id === selectedConnection.fromId,
        ) ?? null,
      to:
        activeMemories.find(
          (memory) => memory.id === selectedConnection.toId,
        ) ?? null,
    }
  }, [activeMemories, selectedConnection])

  const localConnections = useMemo(() => {
    const localNotes = memories.filter(
      (memory): memory is MemoryNode & { source: 'local' } => memory.source === 'local',
    )
    const byReference = new Map<string, string>()
    for (const note of localNotes) {
      for (const key of noteReferenceKeys(note)) {
        byReference.set(key, note.id)
      }
    }

    const connections = new Map<string, string[]>()
    for (const note of localNotes) {
      const targets = new Set<string>()
      for (const relation of note.relations ?? []) {
        const targetId = byReference.get(noteReferenceKey(relation.target))
        if (targetId && targetId !== note.id) targets.add(targetId)
      }
      connections.set(note.id, [...targets])
    }
    return connections
  }, [memories])

  /**
   * 记忆线 = 点击的那条连线所在的「关系链路」。
   * 连线本身只有两个端点，这里沿 relations 做一次无向 BFS，
   * 把两端之间的途经节点也展开，按时间排序后就是这条线的时间线。
   */
  const lineTimeline = useMemo(() => {
    if (!selectedConnection) return []
    const byId = new Map(activeMemories.map((memory) => [memory.id, memory]))
    const start = byId.get(selectedConnection.fromId)
    const end = byId.get(selectedConnection.toId)
    if (!start || !end) {
      return [start, end].filter((memory): memory is MemoryNode => Boolean(memory))
    }

    const adjacency = new Map<string, string[]>()
    const link = (from: string, to: string) => {
      const list = adjacency.get(from) ?? []
      list.push(to)
      adjacency.set(from, list)
    }
    for (const [from, targets] of localConnections) {
      for (const to of targets) {
        link(from, to)
        link(to, from)
      }
    }

    const parent = new Map<string, string | null>([[start.id, null]])
    const queue: string[] = [start.id]
    while (queue.length > 0) {
      const currentId = queue.shift() as string
      if (currentId === end.id) break
      for (const nextId of adjacency.get(currentId) ?? []) {
        if (parent.has(nextId)) continue
        parent.set(nextId, currentId)
        queue.push(nextId)
      }
    }

    const path: string[] = []
    let cursor: string | null = end.id
    while (cursor) {
      path.unshift(cursor)
      cursor = parent.get(cursor) ?? null
    }
    const ids = path.length > 1 ? path : [start.id, end.id]
    return ids
      .map((id) => byId.get(id))
      .filter((memory): memory is MemoryNode => Boolean(memory))
      .sort((left, right) =>
        (left.createdAt ?? '').localeCompare(right.createdAt ?? ''),
      )
  }, [activeMemories, localConnections, selectedConnection])

  /** 顶部概览用的页面级统计：关联线、来源占比、时间跨度 */
  const pageStats = useMemo(() => {
    const ids = new Set(activeMemories.map((memory) => memory.id))
    let edges = 0
    for (const [from, targets] of localConnections) {
      if (!ids.has(from)) continue
      for (const to of targets) {
        if (ids.has(to) && from < to) edges += 1
      }
    }
    const times = activeMemories
      .map((memory) => memory.createdAt)
      .filter((value): value is string => Boolean(value))
      .sort()
    return {
      edges,
      local: activeMemories.filter((memory) => memory.source === 'local').length,
      cloud: activeMemories.filter((memory) => memory.source === 'cloud').length,
      first: times[0] ?? '',
      last: times[times.length - 1] ?? '',
    }
  }, [activeMemories, localConnections])

  const selectedChain = useMemo(() => {
    if (!selectedId) return []
    const byId = new Map(memories.map((memory) => [memory.id, memory]))
    const parentById = new Map<string, string>()

    for (const source of memories) {
      const targets = localConnections.get(source.id) ?? []
      for (const targetId of targets) {
        const target = byId.get(targetId)
        if (!target || source.importance < target.importance) continue
        const existingId = parentById.get(targetId)
        const existing = existingId ? byId.get(existingId) : null
        if (
          !existing ||
          source.importance > existing.importance ||
          (source.importance === existing.importance &&
            (source.createdAt ?? '') < (existing.createdAt ?? ''))
        ) {
          parentById.set(targetId, source.id)
        }
      }
    }

    const visited = new Set<string>()
    const upward: MemoryNode[] = []
    let cursorId: string | undefined = selectedId
    while (cursorId && !visited.has(cursorId) && upward.length < 32) {
      const memory = byId.get(cursorId)
      if (!memory) break
      visited.add(cursorId)
      upward.unshift(memory)
      cursorId = parentById.get(cursorId)
    }

    const downward: MemoryNode[] = []
    let cursor = byId.get(selectedId)
    while (cursor && downward.length < 32) {
      const currentImportance = cursor.importance
      const candidates = (localConnections.get(cursor.id) ?? [])
        .map((id) => byId.get(id))
        .filter(
          (memory): memory is MemoryNode =>
            memory !== undefined &&
            !visited.has(memory.id) &&
            memory.importance <= currentImportance,
        )
        .sort(
          (left, right) =>
            right.importance - left.importance ||
            (left.createdAt ?? '').localeCompare(right.createdAt ?? ''),
        )
      const next = candidates[0]
      if (!next) break
      visited.add(next.id)
      downward.push(next)
      cursor = next
    }

    return [...upward, ...downward]
  }, [localConnections, memories, selectedId])

  useEffect(() => {
    setSelectedId(null)
    setSelectedConnection(null)
  }, [activeAgentId, sourceFilter, viewMode])

  const stars: NebulaStar[] = useMemo(
    () =>
      activeMemories.map((memory) => ({
        id: memory.id,
        importance: memory.importance ?? 1,
        label: memory.noteTitle || memory.content,
        observationCount:
          memory.observations?.length ||
          memory.content.split(/\n+/).filter(Boolean).length,
        connections:
          memory.source === 'local'
            ? localConnections.get(memory.id) ?? []
            : undefined,
      })),
    [activeMemories, localConnections],
  )

  const coreAvatar =
    activeEntry?.avatar && /^(https?:|data:|\/)/i.test(activeEntry.avatar)
      ? attachUrl(activeEntry.avatar)
      : undefined

  const handleDelete = async () => {
    if (!selected || deleting) return
    setDeleting(true)
    try {
      if (selected.source === 'local') {
        await window.memoryNotes?.remove(selected.id.replace(/^local:/, ''))
      } else {
        await deleteAgentMemory(selected.id)
        if (selected.memoryKey === 'relationship_state') {
          await window.memoryNotes?.remove(
            `${selected.agentId}/relationship_state.md`,
          )
        }
      }
      setMemories((current) => current.filter((item) => item.id !== selected.id))
      setSelectedId(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-(--color-bg-primary) text-(--color-text-primary)">
      <aside className="flex w-60 shrink-0 flex-col border-r border-(--color-border) bg-(--color-bg-secondary)">
        <div className="flex items-center gap-2 px-3 py-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            title="返回"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">记忆</div>
            <div className="text-[11px] text-(--color-text-secondary)">
              {logicalMemories.length} 条 · {entries.length} 个角色
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {entries.map((entry) => {
            const active = entry.id === activeAgentId
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setActiveAgentId(entry.id)}
                className={`mb-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${
                  active
                    ? 'bg-(--color-accent)/12 text-(--color-text-primary)'
                    : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover)'
                }`}
              >
                {entry.avatar && /^(https?:|data:|\/)/i.test(entry.avatar) ? (
                  <img
                    src={attachUrl(entry.avatar)}
                    alt={entry.name}
                    className="size-8 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-accent)/15 text-xs font-medium text-(--color-accent)"
                    aria-hidden="true"
                  >
                    {(entry.avatar || entry.name).slice(0, 1)}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{entry.name}</span>
                  <span className="block text-[11px] text-(--color-text-secondary)">
                    {entry.count} 条记忆
                  </span>
                </span>
                {active && <span className="size-1.5 rounded-full bg-(--color-accent)" />}
              </button>
            )
          })}

          {!loading && entries.length === 0 && (
            <p className="px-2 py-6 text-center text-[12px] leading-relaxed text-(--color-text-secondary)">
              还没有角色记忆，先和角色聊几句吧
            </p>
          )}
        </div>
      </aside>

      <main className="relative min-w-0 flex-1">
        <div
          className={`pointer-events-none absolute left-5 top-4 z-10 flex flex-col gap-2 rounded-2xl border border-(--color-border) bg-(--color-bg-primary)/75 px-3 py-2 backdrop-blur-md ${
            selectedConnection ? 'max-w-[calc(100%-26rem)]' : ''
          }`}
        >
          <div>
            <h1 className="text-[15px] font-medium">{activeEntry?.name ?? '记忆星图'}</h1>
            <p className="mt-0.5 text-[11px] text-(--color-text-secondary)">
              {activeMemories.length} 条记忆漂浮在这片海里 · 点光点看内容
            </p>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', '全部'],
                ['cloud', '框架记忆'],
                ['local', '本地记忆'],
              ] as Array<[SourceFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setSourceFilter(value)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  sourceFilter === value
                    ? 'border-(--color-accent)/50 bg-(--color-accent)/12 text-(--color-accent)'
                    : 'border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                {label}
              </button>
            ))}

            {localAvailable && (
              <button
                type="button"
                onClick={() => void reloadLocalMemories()}
                disabled={refreshingLocal}
                title="重新读取 Obsidian 记忆库"
                className="ml-1 flex size-7 cursor-pointer items-center justify-center rounded-full border border-(--color-border) text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary) disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw
                  className={`size-3.5 ${refreshingLocal ? 'animate-spin' : ''}`}
                />
              </button>
            )}

            <div className="relative ml-1">
              <button
                type="button"
                onClick={() => setMoreOpen((open) => !open)}
                aria-expanded={moreOpen}
                title="更多选项"
                className={`flex size-7 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                  moreOpen
                    ? 'border-(--color-accent)/50 text-(--color-accent)'
                    : 'border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                <MoreHorizontal className="size-4" />
              </button>

              {moreOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setMoreOpen(false)}
                  />
                  <div className="absolute right-0 top-9 z-40 w-48 overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-1 shadow-xl">
                    {localAvailable && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false)
                          void window.memoryNotes?.openVault()
                        }}
                        className="flex w-full cursor-pointer items-center rounded-lg px-2 py-1.5 text-left text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                      >
                        打开记忆库
                      </button>
                    )}
                    {localAvailable && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false)
                          void window.ipcRenderer
                            .invoke('soul:open-root')
                            .then((result) => {
                              if (!result?.ok) {
                                message.error(
                                  result?.error || '打开灵魂目录失败',
                                )
                              }
                            })
                        }}
                        className="flex w-full cursor-pointer items-center rounded-lg px-2 py-1.5 text-left text-[11px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                      >
                        打开灵魂目录
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="pointer-events-none flex flex-wrap items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
            {pageStats.edges > 0 && (
              <span className="rounded-full bg-(--color-bg-secondary)/70 px-2 py-0.5">
                关联 {pageStats.edges}
              </span>
            )}
            <span className="rounded-full bg-(--color-bg-secondary)/70 px-2 py-0.5">
              本地 {pageStats.local}
            </span>
            <span className="rounded-full bg-(--color-bg-secondary)/70 px-2 py-0.5">
              框架 {pageStats.cloud}
            </span>
            {pageStats.first && pageStats.last && (
              <span className="rounded-full bg-(--color-bg-secondary)/70 px-2 py-0.5 tabular-nums">
                {pageStats.first.slice(0, 10)} → {pageStats.last.slice(0, 10)}
              </span>
            )}
          </div>
        </div>

        <MemoryNebula
          stars={stars}
          mode={viewMode}
          selectedId={selectedId}
          selectedConnection={selectedConnection}
          chainIds={selectedChain.map((memory) => memory.id)}
          onSelect={(id) => {
            setSelectedConnection(null)
            setSelectedId(id)
          }}
          onSelectConnection={(connection) => {
            setSelectedId(null)
            setSelectedConnection(connection)
          }}
          theme={starTheme}
          coreLabel={activeEntry?.name ?? '角色'}
          coreAvatar={coreAvatar}
        />

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-(--color-bg-primary)/40">
            <Loader2 className="size-5 animate-spin text-(--color-text-secondary)" />
          </div>
        )}

        {!loading && activeMemories.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-full bg-(--color-accent)/12 text-(--color-accent)"
            >
              <Sparkles className="size-4" />
            </span>
          </div>
        )}

        {error && (
          <div className="absolute inset-x-0 top-40 flex justify-center">
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-500">
              {error}
            </p>
          </div>
        )}

        {selected && (
          <div className="absolute bottom-5 left-5 z-20 w-[min(380px,calc(100%-2.5rem))] rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/95 p-4 shadow-xl backdrop-blur-md">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="rounded-full px-2 py-0.5 text-[10px]"
                  style={{
                    color: importanceColor(selected.importance),
                    background: `${importanceColor(selected.importance)}1f`,
                  }}
                >
                  {categoryLabel(selected.category)}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                    selected.source === 'local'
                      ? 'bg-emerald-500/12 text-emerald-500'
                      : 'bg-(--color-accent)/12 text-(--color-accent)'
                  }`}
                >
                  {selected.source === 'local' ? '本地 · Obsidian' : '框架记忆'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                title="关闭"
                className="flex size-6 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover)"
              >
                <X className="size-3.5" />
              </button>
            </div>

            {selectedChain.length > 1 && (
              <div className="mb-3 overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-primary)/45">
                <button
                  type="button"
                  onClick={() => setChainOpen((open) => !open)}
                  aria-expanded={chainOpen}
                  className="flex w-full cursor-pointer items-center justify-between px-3 py-2 transition-colors hover:bg-(--color-sidebar-hover)"
                >
                  <span className="text-[11px] font-medium text-(--color-text-primary)">
                    记忆链 · {selectedChain.length} 段
                  </span>
                  <ChevronDown
                    className={`size-3.5 text-(--color-text-secondary) transition-transform ${
                      chainOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {chainOpen && (
                  <div className="max-h-44 overflow-y-auto border-t border-(--color-border)">
                    {selectedChain.map((memory, index) => (
                    <button
                      key={memory.id}
                      type="button"
                      onClick={() => setSelectedId(memory.id)}
                      className={`flex w-full cursor-pointer items-start gap-2 border-b border-(--color-border) px-3 py-2 text-left last:border-b-0 ${
                        memory.id === selected.id
                          ? 'bg-(--color-accent)/8'
                          : 'hover:bg-(--color-sidebar-hover)'
                      }`}
                    >
                      <span
                        className="mt-1 size-1.5 shrink-0 rounded-full"
                        style={{
                          background: importanceColor(memory.importance),
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[11px] text-(--color-text-primary)">
                            {memory.noteTitle ||
                              memory.content.slice(0, 24) ||
                              `记忆 ${index + 1}`}
                          </span>
                          {memory.id === selected.id && (
                            <span className="shrink-0 text-[9px] text-(--color-accent)">
                              当前
                            </span>
                          )}
                          {memory.id !== selected.id && (
                            <span className="shrink-0 text-[9px] text-(--color-text-secondary)">
                              {index <
                              selectedChain.findIndex(
                                (item) => item.id === selected.id,
                              )
                                ? '上级'
                                : '后续'}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-(--color-text-secondary)">
                          {memory.content.replace(/\s+/g, ' ').slice(0, 60)}
                        </span>
                      </span>
                    </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="text-[13px] leading-relaxed text-(--color-text-primary)">
              {selected.content}
            </p>
            <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-(--color-text-secondary)">
              <span className="min-w-0">
                重要度 {selected.importance} · {formatTime(selected.createdAt)}
                {Number(selected.metadata?.revision) > 1 && (
                  <span className="ml-1 text-(--color-accent)">
                    · 自我迭代 v{Number(selected.metadata?.revision)}
                  </span>
                )}
                {selected.notePath && (
                  <span className="mt-1 block truncate opacity-70" title={selected.notePath}>
                    {selected.notePath}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={deleting}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-50"
              >
                <Trash2 className="size-3" />
                删除
              </button>
            </div>
            {typeof selected.metadata?.revision_reason === 'string' &&
              selected.metadata.revision_reason && (
                <p className="mt-2 rounded-lg bg-(--color-bg-primary)/60 px-2.5 py-2 text-[10px] leading-relaxed text-(--color-text-secondary)">
                  本次升级原因：{selected.metadata.revision_reason}
                </p>
              )}
          </div>
        )}

        {selectedConnection && (selectedRelation?.from || selectedRelation?.to) && (
          <aside className="absolute right-4 top-4 bottom-4 z-20 flex w-[min(372px,calc(100%-2rem))] flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/95 shadow-2xl backdrop-blur-md">
            <div className="shrink-0 border-b border-(--color-border) px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-(--color-text-primary)">
                    记忆线
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-(--color-text-secondary)">
                    {selectedRelation?.from
                      ? memoryTitle(selectedRelation.from)
                      : '—'}
                    <span className="mx-1 opacity-60">↔</span>
                    {selectedRelation?.to ? memoryTitle(selectedRelation.to) : '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedConnection(null)}
                  title="关闭"
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover)"
                >
                  <X className="size-3.5" />
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
                <span className="rounded-full bg-(--color-bg-primary)/60 px-2 py-0.5">
                  {lineTimeline.length} 个节点
                </span>
                {lineTimeline.length > 1 &&
                  lineTimeline[0].createdAt &&
                  lineTimeline[lineTimeline.length - 1].createdAt && (
                    <span className="rounded-full bg-(--color-bg-primary)/60 px-2 py-0.5 tabular-nums">
                      {formatTime(lineTimeline[0].createdAt)} →{' '}
                      {formatTime(lineTimeline[lineTimeline.length - 1].createdAt)}
                    </span>
                  )}
                {lineTimeline.some((memory) => (memory.observations?.length ?? 0) > 0) && (
                  <span className="rounded-full bg-(--color-bg-primary)/60 px-2 py-0.5">
                    {lineTimeline.reduce(
                      (total, memory) => total + (memory.observations?.length ?? 0),
                      0,
                    )}{' '}
                    条观察
                  </span>
                )}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {lineTimeline.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-(--color-text-secondary)">
                  这条线暂时没有可展开的点滴。
                </p>
              ) : (
                <ol className="relative ml-1 space-y-3 border-l border-(--color-border) pl-4">
                  {lineTimeline.map((memory) => {
                    const color = importanceColor(memory.importance)
                    return (
                      <li key={memory.id} className="relative">
                        <span
                          className="absolute -left-[21px] top-1.5 size-2 rounded-full"
                          style={{ background: color, boxShadow: `0 0 6px ${color}` }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedConnection(null)
                            setSelectedId(memory.id)
                          }}
                          className="w-full cursor-pointer rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="min-w-0 truncate text-[11px] font-medium text-(--color-text-primary)">
                              {memoryTitle(memory)}
                            </span>
                            <span className="shrink-0 text-[10px] tabular-nums text-(--color-text-secondary)">
                              {formatTime(memory.createdAt)}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-relaxed text-(--color-text-secondary)">
                            {memoryExcerpt(memory)}
                          </span>
                          {(memory.observations ?? []).slice(0, 3).map((observation, index) => (
                            <span
                              key={index}
                              className="mt-0.5 flex gap-1.5 text-[10px] leading-relaxed text-(--color-text-secondary)"
                            >
                              <span className="mt-1.5 size-0.5 shrink-0 rounded-full bg-current opacity-60" />
                              <span className="line-clamp-2">{observation}</span>
                            </span>
                          ))}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>

            <div className="shrink-0 border-t border-(--color-border) px-4 py-2 text-[10px] text-(--color-text-secondary)">
              点任意节点可查看它自己的完整记忆链
            </div>
          </aside>
        )}
      </main>
    </div>
  )
}
