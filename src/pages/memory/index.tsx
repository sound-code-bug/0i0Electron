import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Loader2,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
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

const IMPORTANCE_LEGEND: Array<{ color: string; label: string }> = [
  { color: '#38bdf8', label: '普通' },
  { color: '#a78bfa', label: '一般' },
  { color: '#f59e0b', label: '重要' },
  { color: '#fb7185', label: '核心' },
]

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

interface AgentEntry {
  id: number
  name: string
  avatar?: string
  count: number
}

/** StrictMode 会把 effect 跑两次，后端对并发有「请勿重复提交」保护 */
let memoryRequest: Promise<Awaited<ReturnType<typeof getAgentMemories>>> | null = null

function loadAgentMemoriesOnce() {
  if (!memoryRequest) {
    memoryRequest = getAgentMemories({ pageSize: 500 }).catch((error) => {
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
  const [deleting, setDeleting] = useState(false)
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [localAvailable, setLocalAvailable] = useState(false)
  const [starTheme, setStarTheme] = useState<'dark' | 'light'>('dark')
  const [viewMode, setViewMode] = useState<NebulaViewMode>('multi')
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
        <div className="pointer-events-none absolute left-5 top-4 z-10 flex flex-col gap-2 rounded-2xl border border-(--color-border) bg-(--color-bg-primary)/75 px-3 py-2 backdrop-blur-md">
          <div>
            <h1 className="text-[15px] font-medium">{activeEntry?.name ?? '记忆星图'}</h1>
            <p className="mt-0.5 text-[11px] text-(--color-text-secondary)">
              {activeMemories.length} 个节点 · 点击记忆查看完整记忆链
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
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

            <div className="ml-1 flex items-center rounded-full border border-(--color-border) p-0.5">
              {(
                [
                  ['single', '单球'],
                  ['multi', '多球'],
                ] as Array<[NebulaViewMode, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setViewMode(value)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    viewMode === value
                      ? 'bg-(--color-accent)/14 text-(--color-accent)'
                      : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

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

            {localAvailable && (
              <button
                type="button"
                onClick={() => void window.memoryNotes?.openVault()}
                title="用文件管理器打开本地记忆库（可直接用 Obsidian 打开该文件夹）"
                className="ml-1 cursor-pointer rounded-full border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
              >
                打开记忆库
              </button>
            )}

            {localAvailable && (
              <button
                type="button"
                onClick={() => {
                  void window.ipcRenderer
                    .invoke('soul:open-root')
                    .then((result) => {
                      if (!result?.ok) {
                        message.error(result?.error || '打开灵魂目录失败')
                      }
                    })
                }}
                title="打开 SOUL.md 所在目录；修改后下一条消息生效"
                className="ml-1 cursor-pointer rounded-full border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
              >
                打开灵魂目录
              </button>
            )}

            <button
              type="button"
              onClick={() => setStarTheme(starTheme === 'dark' ? 'light' : 'dark')}
              title={starTheme === 'dark' ? '切换到纯白星图' : '切换到纯黑星图'}
              className="ml-1 flex size-6 cursor-pointer items-center justify-center rounded-full border border-(--color-border) text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
            >
              {starTheme === 'dark' ? <Sun className="size-3" /> : <Moon className="size-3" />}
            </button>
          </div>

          <div className="pointer-events-none flex flex-wrap items-center gap-3 text-[10px] text-(--color-text-secondary)">
            {IMPORTANCE_LEGEND.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1">
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: item.color, boxShadow: `0 0 6px ${item.color}` }}
                />
                {item.label}
              </span>
            ))}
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
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-[11px] font-medium text-(--color-text-primary)">
                    整条记忆链 · 上级 → 当前 → 后续
                  </span>
                  <span className="text-[10px] text-(--color-text-secondary)">
                    {selectedChain.length} 段
                  </span>
                </div>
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

        {selectedRelation?.from && selectedRelation.to && (
          <div className="absolute bottom-5 left-5 z-20 w-[min(430px,calc(100%-2.5rem))] rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/95 p-4 shadow-xl backdrop-blur-md">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-(--color-text-primary)">
                  记忆关联
                </p>
                <p className="mt-0.5 text-[10px] text-(--color-text-secondary)">
                  点击连线查看它连接的两条记忆
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConnection(null)}
                title="关闭"
                className="flex size-6 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover)"
              >
                <X className="size-3.5" />
              </button>
            </div>

            {[selectedRelation.from, selectedRelation.to].map((memory, index) => (
              <button
                key={`${memory.id}-${index}`}
                type="button"
                onClick={() => {
                  setSelectedConnection(null)
                  setSelectedId(memory.id)
                }}
                className="mb-1.5 flex w-full cursor-pointer items-start gap-2 rounded-xl border border-(--color-border) bg-(--color-bg-primary)/55 px-3 py-2 text-left transition-colors last:mb-0 hover:bg-(--color-sidebar-hover)"
              >
                <span
                  className="mt-1.5 size-2 shrink-0 rounded-full"
                  style={{
                    background: importanceColor(memory.importance),
                    boxShadow: `0 0 7px ${importanceColor(memory.importance)}`,
                  }}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-medium text-(--color-text-primary)">
                    {memory.noteTitle || categoryLabel(memory.category)}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-(--color-text-secondary)">
                    {memory.content.slice(0, 130)}
                    {memory.content.length > 130 ? '…' : ''}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
