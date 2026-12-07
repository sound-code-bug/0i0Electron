import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronDown,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import {
  deleteAgentMemory,
  getAgentMemories,
  getMemoryOverview,
  type AgentMemoryItem,
  type MemoryOverviewResponse,
} from '@/services/api/client-settings'
import { getAgents, type Agent } from '@/services/api/client-characters'
import VirtualLifeMemoryDialog from './components/VirtualLifeMemoryDialog'
import { message } from '@/components/ui/message'
import { useConfirm } from '@/components/ui/use-confirm'
import type { LocalMemoryNote, MemoryRelation } from '@/types/memory-notes'
import { attachUrl } from '@/utils/attach'
import { useTheme } from '@/contexts/ThemeContext'
import MemoryGraph3D, {
  type CoreModule,
  type NebulaConnection,
  type NebulaStar,
  type NebulaViewMode,
} from './MemoryGraph3D'

const CATEGORY_LABELS: Record<string, string> = {
  preference: '偏好',
  knowledge: '知识',
  relationship: '关系成长',
  event: '事件',
  goal: '目标',
  identity: '身份',
  fact: '事实',
  state: '状态',
  emotion: '情绪',
  habit: '习惯',
  skill: '技能',
  reward: '奖励',
}

/** 人脑结构 → Agent 记忆模块 */
export type BrainModule =
  | 'neuron'
  | 'network'
  | 'hippocampus'
  | 'cortex'
  | 'prefrontal'
  | 'amygdala'
  | 'hypothalamus'
  | 'accumbens'
  | 'basal_ganglia'
  | 'cerebellum'
  | 'astrocyte'
  | 'neurotransmitter'

const BRAIN_SYSTEMS: Array<{
  key: 'neural' | 'cognitive' | 'emotional' | 'behavioral'
  label: string
  description: string
}> = [
  { key: 'neural', label: '神经基础系统', description: '信息传输、模块连接、状态调节和系统维护' },
  { key: 'cognitive', label: '认知与记忆系统', description: '经历记录、知识积累、理解、思考、计划和决策' },
  { key: 'emotional', label: '情绪与动机系统', description: '情绪、欲望、需求、奖励、依恋和驱动力' },
  { key: 'behavioral', label: '行为与学习系统', description: '行为选择、习惯形成、技能学习和行为优化' },
]

const BRAIN_MODULES: Array<{
  key: BrainModule
  system: 'neural' | 'cognitive' | 'emotional' | 'behavioral'
  label: string
  description: string
}> = [
  { key: 'neuron', system: 'neural', label: '神经元', description: '基础信息处理单元' },
  { key: 'network', system: 'neural', label: '神经网络', description: '模块之间的关联网络' },
  { key: 'astrocyte', system: 'neural', label: '星形胶质细胞', description: '记忆和信息处理环境维护' },
  { key: 'neurotransmitter', system: 'neural', label: '神经递质', description: '情绪、动机、注意力调节机制' },
  { key: 'hippocampus', system: 'cognitive', label: '海马体', description: '经历记忆、事件记忆' },
  { key: 'cortex', system: 'cognitive', label: '大脑皮层', description: '知识、理解、思考' },
  { key: 'prefrontal', system: 'cognitive', label: '前额叶', description: '计划、判断、决策' },
  { key: 'amygdala', system: 'emotional', label: '杏仁核', description: '情绪评价、威胁识别' },
  { key: 'hypothalamus', system: 'emotional', label: '下丘脑', description: '生理需求、内部状态' },
  { key: 'accumbens', system: 'emotional', label: '伏隔核', description: '奖励、欲望、动机' },
  { key: 'basal_ganglia', system: 'behavioral', label: '基底神经节', description: '习惯、行为选择' },
  { key: 'cerebellum', system: 'behavioral', label: '小脑', description: '行为优化、技能自动化' },
]

/** 会按脑区过滤记忆的模块；其余是聚合视图 */
const FILTER_MODULES = new Set<BrainModule>([
  'hippocampus',
  'cortex',
  'prefrontal',
  'amygdala',
  'hypothalamus',
  'accumbens',
  'basal_ganglia',
  'cerebellum',
])

const MEMORY_TYPE_META: Array<{ key: string; label: string; owner: string }> = [
  { key: 'sensory', label: '感觉记忆', owner: '感知系统' },
  { key: 'working', label: '工作记忆', owner: '前额叶' },
  { key: 'episodic', label: '情景记忆', owner: '海马体' },
  { key: 'autobiographical', label: '自传体记忆', owner: '海马体 + 自我系统' },
  { key: 'semantic', label: '语义记忆', owner: '大脑皮层' },
  { key: 'emotional', label: '情绪记忆', owner: '杏仁核' },
  { key: 'relationship', label: '关系记忆', owner: '关系系统 + 海马体' },
  { key: 'procedural', label: '程序记忆', owner: '小脑 + 基底神经节' },
  { key: 'habit', label: '习惯记忆', owner: '基底神经节' },
  { key: 'reward', label: '奖励记忆', owner: '伏隔核' },
  { key: 'goal', label: '目标记忆', owner: '前额叶 + 下丘脑' },
  { key: 'self', label: '自我记忆', owner: '自我认知系统' },
]

const MEMORY_LAYER_META = [
  { key: 'L1', label: 'L1 当前层', description: '工作记忆、当前对话、当前场景与任务' },
  { key: 'L2', label: 'L2 经历层', description: '情景与情绪记忆：发生过什么、当时感受' },
  { key: 'L3', label: 'L3 认知层', description: '知识、关系、自我与目标：沉淀后的理解' },
  { key: 'L4', label: 'L4 技能层', description: '程序、习惯与奖励：可自动执行的行为' },
]

const MODULE_BY_CATEGORY: Record<string, BrainModule> = {  fact: 'cortex',
  knowledge: 'cortex',
  identity: 'cortex',
  preference: 'accumbens',
  relationship: 'amygdala',
  emotion: 'amygdala',
  state: 'hypothalamus',
  event: 'hippocampus',
  goal: 'prefrontal',
  plan: 'prefrontal',
  decision: 'prefrontal',
  habit: 'basal_ganglia',
  skill: 'cerebellum',
}

function moduleForCategory(category: string, memoryKey?: string): BrainModule {
  if (memoryKey === 'relationship_state') return 'amygdala'
  if (memoryKey === 'self_reflection') return 'prefrontal'
  if (memoryKey === 'agent_learning') return 'cerebellum'
  return MODULE_BY_CATEGORY[category] ?? 'cortex'
}

/** 生命状态里的对象/数组转成可读文本 */
function formatLifeText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  if (Array.isArray(value)) {
    const parts = value
      .slice(0, 6)
      .map((item) => formatLifeText(item))
      .filter((item) => item !== '—')
    return parts.length > 0 ? parts.join(' · ') : '—'
  }
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .slice(0, 10)
      .map(([key, item]) => `${key}：${formatLifeText(item)}`)
    return parts.length > 0 ? parts.join('\n') : '—'
  }
  return '—'
}

function formatLifeDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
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
  module?: BrainModule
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
    module: moduleForCategory(note.tags[0] ?? 'knowledge', note.memoryKey),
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
  const [activeModule, setActiveModule] = useState<BrainModule>('neuron')
  const [showLife, setShowLife] = useState(false)
  const [virtualLifeOpen, setVirtualLifeOpen] = useState(false)
  const [showCore, setShowCore] = useState(false)
  const [layoutMode, setLayoutMode] = useState<'graph' | 'list'>('graph')
  const [searchQuery, setSearchQuery] = useState('')
  const [overview, setOverview] = useState<MemoryOverviewResponse | null>(null)
  const [localAvailable, setLocalAvailable] = useState(false)
  const { theme: appTheme } = useTheme()
  // 星图皮肤跟随应用主题：浅色界面里不再出现一块突兀的黑色画布。
  const starTheme = appTheme === 'dark' ? 'dark' : 'light'
  const nebulaViewMode: NebulaViewMode = 'multi'
  const [moreOpen, setMoreOpen] = useState(false)
  const confirmDialog = useConfirm()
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
                module:
                  (item.module as BrainModule | undefined) ??
                  moduleForCategory(item.category, item.memoryKey),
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
  const activeModuleMeta = BRAIN_MODULES.find(
    (module) => module.key === activeModule,
  )

  useEffect(() => {
    if (!activeAgentId) {
      setOverview(null)
      return
    }
    let alive = true
    void getMemoryOverview(activeAgentId)
      .then((result) => {
        if (!alive) return
        if (result?.status === 200 && result.data) setOverview(result.data)
      })
      .catch(() => {
        // 总览只用于生命状态中心，失败不影响记忆列表
      })
    return () => {
      alive = false
    }
  }, [activeAgentId])

  const lifeState = overview?.life_state
  const agentMemories = useMemo(
    () => logicalMemories.filter((memory) => Number(memory.agentId) === activeAgentId),
    [logicalMemories, activeAgentId],
  )
  const relationshipMemory = agentMemories.find(
    (memory) => memory.memoryKey === 'relationship_state',
  )
  const selfReflectionMemory = agentMemories.find(
    (memory) => memory.memoryKey === 'self_reflection',
  )
  const layerCountOf = (key: string) =>
    overview?.layers?.find((layer) => layer.key === key)?.count ??
    agentMemories.filter((memory) => (memory.memoryLayer ?? 'L3') === key).length
  const typeCountOf = (key: string) =>
    overview?.memory_types?.find((type) => type.key === key)?.count ??
    agentMemories.filter((memory) => (memory.memoryType ?? 'semantic') === key).length
  const activeMemories = useMemo(
    () =>
      agentMemories
        .filter((memory) => sourceFilter === 'all' || memory.source === sourceFilter)
        .filter((memory) => {
          const keyword = searchQuery.trim().toLowerCase()
          if (!keyword) return true
          return `${memory.content} ${memory.category} ${memory.noteTitle ?? ''}`
            .toLowerCase()
            .includes(keyword)
        })
        .filter((memory) => {
          if (!FILTER_MODULES.has(activeModule)) return true
          const module =
            memory.module ?? moduleForCategory(memory.category, memory.memoryKey)
          return module === activeModule
        }),
    [agentMemories, sourceFilter, activeModule, searchQuery],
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

  /** 脑区条数：真实模块按 module 统计，聚合模块单独算 */
  const moduleCounts = useMemo(() => {
    const counts = Object.fromEntries(
      BRAIN_MODULES.map((module) => [module.key, 0]),
    ) as Record<BrainModule, number>
    counts.neuron = agentMemories.length
    counts.astrocyte = agentMemories.length
    counts.neurotransmitter = agentMemories.length
    for (const memory of agentMemories) {
      const key =
        memory.module ?? moduleForCategory(memory.category, memory.memoryKey)
      counts[key] = (counts[key] ?? 0) + 1
    }
    const ids = new Set(agentMemories.map((memory) => memory.id))
    let edges = 0
    for (const [from, targets] of localConnections) {
      if (!ids.has(from)) continue
      for (const to of targets) {
        if (ids.has(to) && from < to) edges += 1
      }
    }
    counts.network = edges
    return counts
  }, [agentMemories, localConnections])

  /** 星形胶质细胞 / 神经递质的聚合指标 */
  const moduleStats = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000
    const recent = agentMemories.filter((memory) => {
      const time = memory.updatedAt ? Date.parse(memory.updatedAt) : 0
      return time >= weekAgo
    }).length
    const avg =
      agentMemories.length > 0
        ? agentMemories.reduce(
            (sum, memory) => sum + (memory.importance || 3),
            0,
          ) / agentMemories.length
        : 0
    const distribution = [5, 4, 3, 2, 1].map((level) => ({
      level,
      count: agentMemories.filter((memory) => memory.importance === level).length,
    }))
    return {
      recent,
      avg: Math.round(avg * 10) / 10,
      distribution,
    }
  }, [agentMemories])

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
  }, [activeAgentId, sourceFilter, activeModule, layoutMode])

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
        // 记忆核心按脑区聚簇、按时间排底部时间线，这两项必须带上
        module: memory.module ?? moduleForCategory(memory.category, memory.memoryKey),
        createdAt: memory.createdAt ?? null,
      })),
    [activeMemories, localConnections],
  )

  /** 记忆核心需要知道每个模块属于哪个系统、有多少条，用来决定节点大小和配色 */
  const coreModules: CoreModule[] = useMemo(
    () =>
      BRAIN_MODULES.map((module) => ({
        key: module.key,
        label: module.label,
        system: module.system,
        count: moduleCounts[module.key] ?? 0,
      })),
    [moduleCounts],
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

      <aside className="flex w-[156px] shrink-0 flex-col border-r border-(--color-border) bg-(--color-bg-secondary)/60">
        <div className="px-3 py-3">
          <div className="text-[12px] font-medium">脑区</div>
          <div className="mt-0.5 text-[10px] text-(--color-text-secondary)">
            按人脑结构划分
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <button
            type="button"
            onClick={() => {
              setShowCore(true)
              setShowLife(false)
              setSelectedId(null)
              setSelectedConnection(null)
            }}
            title="12 类记忆 × 4 层存储"
            className={`mb-1.5 flex w-full cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-2 text-left text-[11.5px] transition-colors ${
              showCore
                ? 'border-(--color-accent)/40 bg-(--color-accent)/12 text-(--color-text-primary)'
                : 'border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
            }`}
          >
            <span className="min-w-0 flex-1 truncate">记忆中枢</span>
            <span className="shrink-0 text-[9px] opacity-60">统一</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLife(true)
              setShowCore(false)
              setSelectedId(null)
              setSelectedConnection(null)
            }}
            title="人格、自我认知、关系、当前状态、时间感、生命周期"
            className={`mb-2 flex w-full cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-2 text-left text-[11.5px] transition-colors ${
              showLife
                ? 'border-(--color-accent)/40 bg-(--color-accent)/12 text-(--color-text-primary)'
                : 'border-(--color-border) text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
            }`}
          >
            <span className="min-w-0 flex-1 truncate">生命状态中心</span>
            <span className="shrink-0 text-[9px] opacity-60">统一</span>
          </button>

          {BRAIN_SYSTEMS.map((system) => (
            <div key={system.key} className="mt-3">
              <div
                title={system.description}
                className="px-2 pb-1 text-[9px] uppercase tracking-[0.08em] text-(--color-text-secondary)/70"
              >
                {system.label}
              </div>
              {BRAIN_MODULES.filter(
                (module) => module.system === system.key,
              ).map((module) => {
                const active = !showLife && module.key === activeModule
                return (
                  <button
                    key={module.key}
                    type="button"
                    onClick={() => {
                      setShowLife(false)
                      setShowCore(false)
                      setActiveModule(module.key)
                    }}
                    title={module.description}
                    className={`mb-0.5 flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                      active
                        ? 'bg-(--color-accent)/12 text-(--color-text-primary)'
                        : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{module.label}</span>
                    <span className="shrink-0 text-[10px] tabular-nums opacity-70">
                      {moduleCounts[module.key]}
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col">
        {showCore && (
          <div className="absolute inset-0 z-30 overflow-y-auto bg-(--color-bg-primary) p-5">
            <div className="mb-4">
              <h1 className="text-[16px] font-medium">统一记忆中枢</h1>
              <p className="mt-1 text-[11px] text-(--color-text-secondary)">
                12 类记忆按脑区产生和使用，共享同一套记忆核心；按 4 层存储。
              </p>
            </div>

            <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {MEMORY_LAYER_META.map((layer) => (
                <section
                  key={layer.key}
                  className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60 p-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-[12px] font-medium">{layer.label}</div>
                    <span className="text-[11px] tabular-nums text-(--color-accent)">
                      {layerCountOf(layer.key)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-(--color-text-secondary)">
                    {layer.description}
                  </p>
                </section>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
              {MEMORY_TYPE_META.map((type) => (
                <section
                  key={type.key}
                  className="rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/60 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11.5px] font-medium">{type.label}</span>
                    <span className="shrink-0 text-[10px] tabular-nums text-(--color-accent)">
                      {typeCountOf(type.key)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-(--color-text-secondary)">
                    {type.owner}
                  </p>
                </section>
              ))}
            </div>
          </div>
        )}

        {showLife && (
          <div className="absolute inset-0 z-30 overflow-y-auto bg-(--color-bg-primary) p-5">
            <div className="mb-4">
              <h1 className="text-[16px] font-medium">统一生命状态中心</h1>
              <p className="mt-1 text-[11px] text-(--color-text-secondary)">
                人格 · 自我认知 · 关系 · 当前状态 · 时间感 · 生命周期
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[
                {
                  title: '人格',
                  hint: '稳定的性格倾向与表达风格，所有脑区共享',
                  value: lifeState?.personality ?? '未建立人格档案',
                },
                {
                  title: '自我认知',
                  hint: '她如何看待自己、记得自己是谁',
                  value:
                    lifeState?.self_cognition ??
                    selfReflectionMemory?.content ??
                    '还没有自我反思记忆',
                },
                {
                  title: '关系',
                  hint: '与当前用户的关系阶段、信任与依恋',
                  value:
                    lifeState?.relationship ??
                    relationshipMemory?.content ??
                    '还没有关系记忆',
                },
                {
                  title: '当前状态',
                  hint: '此刻在做什么、情绪与驱力',
                  value:
                    [
                      lifeState?.current?.activity
                        ? `正在：${formatLifeText(lifeState.current.activity)}`
                        : '',
                      lifeState?.current?.emotion
                        ? `情绪：${formatLifeText(lifeState.current.emotion)}`
                        : '',
                      lifeState?.current?.drives
                        ? `驱力：${formatLifeText(lifeState.current.drives)}`
                        : '',
                      lifeState?.current?.availability
                        ? `可交流：${formatLifeText(lifeState.current.availability)}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join('\n') || '暂时没有状态记录',
                },
                {
                  title: '需求',
                  hint: '下丘脑：需求强度越高越迫切，互动会被安抚',
                  value:
                    (lifeState?.current?.needs ?? [])
                      .map((need) => `${need.label}：${Math.round(need.value)}`)
                      .join('\n') || '还没有需求记录',
                },
                {
                  title: '行为习惯',
                  hint: '基底神经节：被奖励强化的行为倾向',
                  value:
                    [
                      ...(overview?.behavior?.habits ?? []).map(
                        (habit) =>
                          `${habit.label}（强度 ${habit.strength} · ${habit.count} 次）`,
                      ),
                      `奖励反馈：${overview?.behavior?.rewards ?? 0} 次`,
                    ].join('\n') || '还没有形成稳定习惯',
                },
                {
                  title: '时间感',
                  hint: '记忆跨度与最近一次互动',
                  value: [
                    `首条记忆：${formatLifeDate(lifeState?.time?.first_memory_at)}`,
                    `最近记忆：${formatLifeDate(lifeState?.time?.last_memory_at)}`,
                    `最近互动：${formatLifeDate(lifeState?.time?.last_interaction_at)}`,
                    `状态更新：${formatLifeDate(lifeState?.time?.state_updated_at)}`,
                  ].join('\n'),
                },
                {
                  title: '生命周期',
                  hint: '角色存在时长与状态版本',
                  value: [
                    `角色创建：${formatLifeDate(lifeState?.lifecycle?.agent_created_at)}`,
                    `状态版本：v${lifeState?.lifecycle?.state_version ?? 0}`,
                    `记忆总量：${lifeState?.lifecycle?.memory_count ?? moduleCounts.neuron}`,
                  ].join('\n'),
                },
              ].map((card) => (
                <section
                  key={card.title}
                  className="rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/60 p-4"
                >
                  <div className="mb-1.5 text-[12px] font-medium">{card.title}</div>
                  <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-(--color-text-secondary)">
                    {formatLifeText(card.value)}
                  </p>
                  <p className="mt-2 text-[10px] leading-relaxed opacity-60">
                    {card.hint}
                  </p>
                </section>
              ))}
            </div>
          </div>
        )}

        <div className="z-20 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-(--color-border) bg-(--color-bg-secondary)/90 px-4 py-2.5 backdrop-blur-xl">
          <div className="min-w-[200px] flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold">
                {activeEntry?.name ?? '记忆星图'}
              </h1>
              <span className="rounded-full bg-(--color-bg-primary) px-2 py-0.5 text-[10px] tabular-nums text-(--color-text-secondary)">
                {activeMemories.length} 条
              </span>
              {pageStats.edges > 0 && (
                <span className="rounded-full bg-(--color-bg-primary) px-2 py-0.5 text-[10px] tabular-nums text-(--color-text-secondary)">
                  关联 {pageStats.edges}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">
              {activeModuleMeta?.label} · {activeModuleMeta?.description}
            </p>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="搜索记忆…"
                className="h-8 w-40 rounded-full border border-(--color-border) bg-(--color-bg-primary)/70 pl-8 pr-2.5 text-[11px] text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50"
              />
            </div>

            <div className="flex rounded-full border border-(--color-border) p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode('graph')}
                title="星图视图"
                className={`flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  layoutMode === 'graph'
                    ? 'bg-(--color-accent)/15 text-(--color-accent)'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                <Network className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('list')}
                title="卡片视图"
                className={`flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  layoutMode === 'list'
                    ? 'bg-(--color-accent)/15 text-(--color-accent)'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                <LayoutGrid className="size-3.5" />
              </button>
            </div>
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

            <button
              type="button"
              onClick={() => setVirtualLifeOpen(true)}
              title="查看心跳、漫游与记忆巩固写入的记忆"
              className="ml-1 flex cursor-pointer items-center gap-1 rounded-full border border-(--color-border) px-2.5 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/50 hover:text-(--color-accent)"
            >
              <Sparkles className="size-3" />
              虚拟生命
            </button>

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
                        onClick={async () => {
                          setMoreOpen(false)
                          const api = window.memoryNotes
                          if (!api?.clear) {
                            message.error('当前客户端不支持清空本地记忆，请更新客户端')
                            return
                          }
                          const ok = await confirmDialog.confirm({
                            title: '清空本地记忆',
                            description:
                              '会删除本地记忆库里的全部记忆笔记，不可恢复。清空前建议先在记忆库里备份。',
                            status: 'error',
                            confirmText: '清空',
                          })
                          if (!ok) return
                          const result = await api.clear()
                          if (!result.ok) {
                            message.error(result.error || '清空失败')
                            return
                          }
                          message.success(`已清空 ${result.data.removed} 篇本地记忆`)
                          await reloadLocalMemories()
                        }}
                        className="flex w-full cursor-pointer items-center rounded-lg px-2 py-1.5 text-left text-[11px] text-red-500 transition-colors hover:bg-red-500/10"
                      >
                        清空本地记忆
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

        {(activeModule === 'astrocyte' || activeModule === 'neurotransmitter') && (
          <div className="pointer-events-auto absolute left-4 top-[104px] z-10 w-[268px] rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/85 p-3 text-[11px] text-(--color-text-secondary) backdrop-blur-xl">
            {activeModule === 'astrocyte' ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span>记忆总量</span>
                  <span className="tabular-nums text-(--color-text-primary)">{moduleCounts.neuron}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>近 7 天更新</span>
                  <span className="tabular-nums text-(--color-text-primary)">{moduleStats.recent}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>平均重要度</span>
                  <span className="tabular-nums text-(--color-text-primary)">{moduleStats.avg}</span>
                </div>
                <p className="mt-1 leading-relaxed text-[10px] opacity-80">
                  负责去重、合并、过期清理与检索索引，保证记忆环境干净可用。
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <div className="text-[10px] uppercase tracking-[0.08em] opacity-70">
                  重要度分布
                </div>
                {moduleStats.distribution.map((item) => {
                  const max = Math.max(1, ...moduleStats.distribution.map((row) => row.count))
                  return (
                    <div key={item.level} className="flex items-center gap-2">
                      <span className="w-8 shrink-0 text-[10px] tabular-nums">L{item.level}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--color-border)">
                        <span
                          className="block h-full rounded-full bg-(--color-accent)"
                          style={{ width: `${Math.round((item.count / max) * 100)}%` }}
                        />
                      </span>
                      <span className="w-6 shrink-0 text-right text-[10px] tabular-nums">{item.count}</span>
                    </div>
                  )
                })}
                <p className="mt-1 leading-relaxed text-[10px] opacity-80">
                  重要度决定检索权重、星图颜色与记忆保留优先级。
                </p>
              </div>
            )}
          </div>
        )}

        <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          <MemoryGraph3D
            stars={stars}
            modules={coreModules}
            mode={nebulaViewMode}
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
        </div>

        {layoutMode === 'list' && (
          <div className="absolute inset-0 z-10 overflow-y-auto bg-(--color-bg-primary) p-4">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {activeMemories.map((memory) => (
                <button
                  key={memory.id}
                  type="button"
                  onClick={() => {
                    setSelectedConnection(null)
                    setSelectedId(memory.id)
                  }}
                  className={`relative flex cursor-pointer flex-col overflow-hidden rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    selectedId === memory.id
                      ? 'border-(--color-accent)/50 bg-(--color-accent)/8'
                      : 'border-(--color-border) bg-(--color-bg-secondary)/70 hover:border-(--color-accent)/30 hover:bg-(--color-bg-secondary)'
                  }`}
                >
                  {/* 重要度用左侧竖条表达：比一个小圆点更容易在一片卡片里扫到 */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-[2px] rounded-r-full"
                    style={{ background: importanceColor(memory.importance) }}
                  />
                  <div className="mb-1.5 flex items-center gap-1.5 pl-1">
                    <span className="text-[9.5px] text-(--color-text-secondary)">
                      {categoryLabel(memory.category)}
                    </span>
                    {memory.source === 'local' && (
                      <span className="rounded-full bg-emerald-500/12 px-1.5 py-px text-[8.5px] text-emerald-500">
                        本地
                      </span>
                    )}
                    {memory.scope === 'conversation' && (
                      <span className="rounded-full bg-amber-500/12 px-1.5 py-px text-[8.5px] text-amber-500">
                        会话
                      </span>
                    )}
                    <span className="ml-auto text-[9px] tabular-nums text-(--color-text-secondary)">
                      {memory.updatedAt?.slice(0, 10) ?? ''}
                    </span>
                  </div>
                  <p className="line-clamp-3 pl-1 text-[11px] leading-[1.6] text-(--color-text-primary)">
                    {memory.content}
                  </p>
                </button>
              ))}
            </div>
            {activeMemories.length === 0 && (
              <p className="py-16 text-center text-[12px] text-(--color-text-secondary)">
                没有匹配的记忆
              </p>
            )}
          </div>
        )}
        </div>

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
          <div className="absolute right-4 top-[104px] z-30 max-h-[calc(100%-120px)] w-[340px] overflow-y-auto rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/95 p-4 shadow-2xl backdrop-blur-xl">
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
                {selected.source === 'cloud' && selected.scope === 'conversation' && (
                  <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-500">
                    会话 · 仅本窗口
                  </span>
                )}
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

            <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[10px] text-(--color-text-secondary)">
              {selected.module && (
                <span className="rounded-md bg-(--color-bg-primary) px-1.5 py-0.5">
                  {BRAIN_MODULES.find((module) => module.key === selected.module)?.label ?? selected.module}
                </span>
              )}
              {selected.memoryType && (
                <span className="rounded-md bg-(--color-bg-primary) px-1.5 py-0.5">
                  {MEMORY_TYPE_META.find((type) => type.key === selected.memoryType)?.label ?? selected.memoryType}
                </span>
              )}
              {selected.memoryLayer && (
                <span className="rounded-md bg-(--color-bg-primary) px-1.5 py-0.5 tabular-nums">
                  {selected.memoryLayer}
                </span>
              )}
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

            <p className="text-[12px] leading-[1.7] text-(--color-text-primary)">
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

      {virtualLifeOpen && (
        <VirtualLifeMemoryDialog
          agentId={activeAgentId || undefined}
          agentName={agents.find((agent) => agent.id === activeAgentId)?.name}
          onClose={() => setVirtualLifeOpen(false)}
        />
      )}

      {confirmDialog.dialog}
    </div>
  )
}
