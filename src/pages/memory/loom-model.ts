import type { AgentMemoryItem } from '@/services/api/client-settings'
import type { LocalMemoryNote } from '@/types/memory-notes'

/**
 * 记忆织机的数据模型。
 *
 * 页面不再按卡片列表排，而是按「分区（布带）× 时间（经线）× 关联（走线）」排，
 * 所以每条记忆都要先补齐三个坐标：归属哪个分区、落在那一天、和谁有关联。
 */

export type MemorySource = 'cloud' | 'local'
export type SystemKey = 'neural' | 'cognitive' | 'emotional' | 'behavioral'

export interface ModuleMeta {
  key: string
  system: SystemKey
  label: string
  description: string
}

/** 12 个分区，顺序即布带从上到下的顺序：先认知，再情绪，再行为 */
export const MODULES: ModuleMeta[] = [
  { key: 'hippocampus', system: 'cognitive', label: '海马体', description: '经历过什么' },
  { key: 'cortex', system: 'cognitive', label: '大脑皮层', description: '知识与理解' },
  { key: 'prefrontal', system: 'cognitive', label: '前额叶', description: '计划与决定' },
  { key: 'amygdala', system: 'emotional', label: '杏仁核', description: '情绪评价' },
  { key: 'hypothalamus', system: 'emotional', label: '下丘脑', description: '内部状态' },
  { key: 'accumbens', system: 'emotional', label: '伏隔核', description: '奖励与动机' },
  { key: 'basal_ganglia', system: 'behavioral', label: '基底神经节', description: '习惯' },
  { key: 'cerebellum', system: 'behavioral', label: '小脑', description: '技能与动作' },
  { key: 'neuron', system: 'neural', label: '神经元', description: '基础单元' },
  { key: 'network', system: 'neural', label: '神经网络', description: '分区之间的连接' },
]

export const MODULE_BY_KEY: Record<string, ModuleMeta> = Object.fromEntries(
  MODULES.map((module) => [module.key, module]),
)

export const SYSTEM_LABEL: Record<SystemKey, string> = {
  cognitive: '认知与记忆系统',
  emotional: '情绪与动机系统',
  behavioral: '行为与学习系统',
  neural: '神经基础系统',
}

export const CATEGORY_LABELS: Record<string, string> = {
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
  reflection: '反思',
}

export const LAYER_LABEL: Record<string, string> = {
  L1: '当前',
  L2: '经历',
  L3: '认知',
  L4: '技能',
}

const MODULE_BY_CATEGORY: Record<string, string> = {
  fact: 'cortex',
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
  reflection: 'prefrontal',
}

export function moduleForCategory(category: string, memoryKey?: string): string {
  if (memoryKey === 'relationship_state') return 'amygdala'
  if (memoryKey === 'self_reflection') return 'prefrontal'
  if (memoryKey === 'agent_learning') return 'cerebellum'
  return MODULE_BY_CATEGORY[category] ?? 'cortex'
}

export function normalizeModule(
  module: string | undefined,
  category: string,
  memoryKey?: string,
): string {
  const key = (module ?? '').trim()
  if (key && MODULE_BY_KEY[key]) return key
  return moduleForCategory(category, memoryKey)
}

export interface LoomMemory {
  id: string
  agentId: number
  agentName: string
  module: string
  moduleLabel: string
  system: SystemKey
  category: string
  layer: string
  importance: number
  scope: string
  memoryType: string
  /** 同一段对话里发生的事，天然就是一件事 */
  conversation: string
  /** 角色当时落下的情绪词，用来连「同一种情绪」的线 */
  emotion: string
  content: string
  createdAt: string
  updatedAt: string
  /** yyyy-mm-dd，落在哪根经线上 */
  day: string
  source: MemorySource
  memoryKey?: string
  notePath?: string
  noteTitle?: string
}

/** 本地时间取日期，避免 UTC 偏移把凌晨的记忆挪到前一天 */
export function dayOf(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function pickEmotion(metadata: Record<string, unknown> | null | undefined): string {
  if (!metadata) return ''
  const episode = metadata.episode as Record<string, unknown> | undefined
  const appraisal = metadata.appraisal as Record<string, unknown> | undefined
  return textOf(episode?.emotion) || textOf(appraisal?.emotion)
}

function pickConversation(metadata: Record<string, unknown> | null | undefined): string {
  if (!metadata) return ''
  const raw = metadata.conversation_id ?? metadata.conversationId
  if (raw === null || raw === undefined || raw === '') return ''
  return String(raw)
}

export function toLoomMemory(item: AgentMemoryItem): LoomMemory {
  const module = normalizeModule(item.module, item.category, item.memoryKey)
  const meta = MODULE_BY_KEY[module] ?? MODULES[0]
  return {
    id: String(item.id),
    agentId: Number(item.agentId) || 0,
    agentName: item.agentName || '角色',
    module,
    moduleLabel: meta.label,
    system: meta.system,
    category: item.category || 'fact',
    layer: item.memoryLayer || 'L3',
    importance: Math.min(5, Math.max(1, Number(item.importance) || 3)),
    scope: item.scope || 'character',
    memoryType: item.memoryType || 'semantic',
    conversation: pickConversation(item.metadata),
    emotion: pickEmotion(item.metadata),
    content: (item.content || '').trim(),
    createdAt: item.createdAt || '',
    updatedAt: item.updatedAt || item.createdAt || '',
    day: dayOf(item.createdAt || ''),
    source: 'cloud',
    memoryKey: item.memoryKey || undefined,
  }
}

export function fromLocalNote(note: LocalMemoryNote): LoomMemory {
  const category = note.tags[0] ?? 'knowledge'
  const module = normalizeModule(undefined, category, note.memoryKey)
  const meta = MODULE_BY_KEY[module] ?? MODULES[0]
  const content = (note.content || note.title || '')
    .replace(/\n?<!--\s*0i0-persona-state:[\s\S]*?-->/i, '')
    .trim()
  return {
    id: `local:${note.id}`,
    agentId: Number(note.agentId) || 0,
    agentName: note.agentName || '本地',
    module,
    moduleLabel: meta.label,
    system: meta.system,
    category,
    layer: 'L3',
    importance: Math.min(5, Math.max(1, Number(note.importance) || 3)),
    scope: 'character',
    memoryType: 'semantic',
    conversation: '',
    emotion: '',
    content,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    day: dayOf(note.createdAt),
    source: 'local',
    memoryKey: note.memoryKey,
    notePath: note.filePath,
    noteTitle: note.title,
  }
}

export function formatClock(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getMonth() + 1}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function excerpt(text: string, limit: number): string {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}
