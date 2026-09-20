import {
  Activity,
  Heart,
  Lock,
  Mail,
  MessageCircle,
  Palette,
  Settings,
  Smartphone,
  Wallet,
} from "lucide-react";

/** 智能体分类：剧情演绎 / 角色 */
export type AgentCategory = 'dialogue' | 'character'
/** 智能体状态 */
export type AgentStatus = 'published' | 'unpublished' | 'reviewing'
/** 统计筛选维度 */
export type StatsRange = 'day' | 'week' | 'month'

export interface AgentItem {
  id: string
  name: string
  category: AgentCategory
  status: AgentStatus
  description: string
  image: string
  useCount: number
  durationMin: number
  updatedAt: string
  /** 详情弹窗数据（可选） */
  tags?: string[]
  soul?: string
  identity?: string
}

export interface PointRecord {
  id: string
  time: string
  type: 'consume' | 'earn'
  amount: number
  desc: string
}

export interface SeriesPoint {
  label: string
  value: number
}

export interface RankItem {
  name: string
  value: number
}

const img = (prompt: string) =>
  `https://coresg-normal.trae.ai/api/ide/v1/text_to_image?prompt=${encodeURIComponent(prompt)}&image_size=landscape_4_3`

export const USER = {
  name: '青竹客',
  id: '12345678',
  expireAt: '2026-12-31',
  points: 520,
  pointsExpireAt: '2026-09-30',
  tags: ['古风创作者', '剧情党', 'AI 绘画'],
  registerAt: '2024-01-01',
  lastLoginAt: '2026-07-30 14:32',
  vip: true,
}

/** 积分获取/消耗记录（台账） */
export const POINT_RECORDS: PointRecord[] = [
  { id: 'p1', time: '07-30 10:24', type: 'consume', amount: 20, desc: 'AI 生成图片 ×1' },
  { id: 'p2', time: '07-30 09:12', type: 'consume', amount: 10, desc: '智能体剧情对话' },
  { id: 'p3', time: '07-29 20:05', type: 'earn', amount: 50, desc: '每日签到奖励' },
  { id: 'p4', time: '07-29 15:40', type: 'consume', amount: 15, desc: 'AI 生成图片 ×1' },
  { id: 'p5', time: '07-28 22:18', type: 'earn', amount: 100, desc: '发布智能体审核通过' },
  { id: 'p6', time: '07-28 14:02', type: 'consume', amount: 8, desc: '智能体剧情对话' },
  { id: 'p7', time: '07-27 11:30', type: 'earn', amount: 30, desc: '邀请好友注册' },
  { id: 'p8', time: '07-27 09:00', type: 'consume', amount: 12, desc: '智能体剧情对话' },
]

/** 我的智能体 */
export const MY_AGENTS: AgentItem[] = [
  {
    id: 'ag-1',
    name: '墨羽的复仇之路',
    category: 'dialogue',
    status: 'published',
    description: '背负家族诅咒的剑客，在复仇与救赎之间抉择的原创剧情线。',
    image: img('anime male samurai in dark kimono with twin swords, moonlight, cinematic lighting'),
    useCount: 1280,
    durationMin: 356,
    updatedAt: '07-28',
  },
  {
    id: 'ag-2',
    name: '星瑶的命运占卜',
    category: 'dialogue',
    status: 'published',
    description: '占星术士星瑶的占卜日常，窥见命运碎片的多分支剧情。',
    image: img('anime female astrologer with starry robes, mystical blue glow, portrait'),
    useCount: 860,
    durationMin: 242,
    updatedAt: '07-25',
  },
  {
    id: 'ag-3',
    name: '雾姬的情报交易',
    category: 'dialogue',
    status: 'reviewing',
    description: '与神秘情报商人雾姬的多次交易博弈，全新剧情章节。',
    image: img('anime female spy in elegant kimono, half face hidden by fan, misty atmosphere'),
    useCount: 0,
    durationMin: 0,
    updatedAt: '07-30',
  },
  {
    id: 'ag-4',
    name: '霜月',
    category: 'character',
    status: 'published',
    description: '冰霜巨龙化形少女，情绪失控时的疗愈对话设定。',
    image: img('anime ice dragon girl with white hair and frost powers, blue eyes, winter forest'),
    useCount: 642,
    durationMin: 198,
    updatedAt: '07-20',
  },
  {
    id: 'ag-5',
    name: '夜影',
    category: 'character',
    status: 'unpublished',
    description: '暗影刺客王牌，冷酷外表下的隐秘往事（草稿）。',
    image: img('anime male assassin in dark cloak, night city rooftop, neon reflections'),
    useCount: 0,
    durationMin: 0,
    updatedAt: '07-15',
  },
  {
    id: 'ag-6',
    name: '凌霄',
    category: 'character',
    status: 'reviewing',
    description: '天机阁最年轻掌门，机关术与阵法的日常互动设定。',
    image: img('anime male young master in white robes, mountain peak, floating devices'),
    useCount: 0,
    durationMin: 0,
    updatedAt: '07-29',
  },
]

// ──────────── 使用统计（按维度生成模拟数据） ────────────

const RANGE_LENGTH: Record<StatsRange, number> = { day: 24, week: 7, month: 30 }

const RANGE_LABEL: Record<StatsRange, (i: number) => string> = {
  day: (i) => `${String(i).padStart(2, '0')}:00`,
  week: (i) => ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i],
  month: (i) => `${i + 1}日`,
}

/** 确定性伪随机序列，避免每次渲染变化 */
function series(range: StatsRange, base: number, variance: number): SeriesPoint[] {
  return Array.from({ length: RANGE_LENGTH[range] }, (_, i) => ({
    label: RANGE_LABEL[range](i),
    value: Math.max(
      0,
      Math.round(base + (Math.abs(Math.sin(i * 1.7) + Math.cos(i * 0.9)) * variance)),
    ),
  }))
}

/** 积分消耗序列（积分） */
export const getConsumeSeries = (range: StatsRange): SeriesPoint[] => series(range, 8, 28)

/** 每日/每小时游玩时长序列（分钟） */
export const getPlaytimeSeries = (range: StatsRange): SeriesPoint[] => series(range, 6, 42)

const RANK_NAMES = ['墨羽的复仇之路', '星瑶的命运占卜', '霜月', '雾姬的情报交易', '夜影', '凌霄']

/** 各智能体使用次数排行 */
export const getAgentUseRank = (range: StatsRange): RankItem[] =>
  RANK_NAMES.map((name, i) => ({
    name,
    value: Math.round((1280 - i * 140) * (range === 'day' ? 0.06 : range === 'week' ? 0.32 : 1)),
  }))

/** 各智能体使用时长排行（分钟） */
export const getPlaytimeRank = (range: StatsRange): RankItem[] =>
  RANK_NAMES.map((name, i) => ({
    name,
    value: Math.round((356 - i * 34) * (range === 'day' ? 0.05 : range === 'week' ? 0.3 : 1)),
  }))

/** 概览统计 */
export const getOverview = (range: StatsRange) => {
  const factor = range === 'day' ? 1 : range === 'week' ? 7 : 30
  return {
    totalConsume: Math.round(438 * (range === 'day' ? 0.06 : range === 'week' ? 0.32 : 1)),
    totalPlaytime: Math.round(2560 * factor * 0.15),
    totalUse: 1280 + 860 + 642,
    totalCreated: 12,
  }
}

/** 智能体创建总量分类统计 */
export const CREATE_STATS = { total: 12, published: 7, unpublished: 3, reviewing: 2 }

// ──────────── 使用记录 ────────────

export interface UseRecord {
  id: string
  name: string
  category: AgentCategory
  image: string
  /** 最近使用时间 */
  lastUsedAt: string
  /** 累计使用次数 */
  useCount: number
  /** 累计时长（分钟） */
  durationMin: number
  /** 是否收藏 */
  starred: boolean
  /** 详情弹窗数据（可选） */
  tags?: string[]
  soul?: string
  identity?: string
}

const AGENT_IMAGE: Record<string, string> = {
  'ag-1': img('anime male samurai in dark kimono with twin swords, moonlight, cinematic lighting'),
  'ag-2': img('anime female astrologer with starry robes, mystical blue glow, portrait'),
  'ag-4': img('anime ice dragon girl with white hair and frost powers, blue eyes, winter forest'),
}

/** 使用过的剧情/角色记录 */
export const USE_RECORDS: UseRecord[] = [
  {
    id: 'ur-1',
    name: '墨羽的复仇之路',
    category: 'dialogue',
    image: AGENT_IMAGE['ag-1'],
    lastUsedAt: '今天 10:24',
    useCount: 128,
    durationMin: 356,
    starred: true,
  },
  {
    id: 'ur-2',
    name: '星瑶的命运占卜',
    category: 'dialogue',
    image: AGENT_IMAGE['ag-2'],
    lastUsedAt: '今天 09:12',
    useCount: 86,
    durationMin: 242,
    starred: false,
  },
  {
    id: 'ur-3',
    name: '霜月',
    category: 'character',
    image: AGENT_IMAGE['ag-4'],
    lastUsedAt: '昨天 21:30',
    useCount: 64,
    durationMin: 198,
    starred: true,
  },
  {
    id: 'ur-4',
    name: '雾姬的情报交易',
    category: 'dialogue',
    image: img('anime female spy in elegant kimono, half face hidden by fan, misty atmosphere'),
    lastUsedAt: '昨天 18:05',
    useCount: 45,
    durationMin: 156,
    starred: false,
  },
  {
    id: 'ur-5',
    name: '夜影',
    category: 'character',
    image: img('anime male assassin in dark cloak, night city rooftop, neon reflections'),
    lastUsedAt: '07-28 22:40',
    useCount: 38,
    durationMin: 120,
    starred: false,
  },
  {
    id: 'ur-6',
    name: '凌霄',
    category: 'character',
    image: img('anime male young master in white robes, mountain peak, floating devices'),
    lastUsedAt: '07-27 16:20',
    useCount: 21,
    durationMin: 88,
    starred: false,
  },
]

/** 智能体/使用记录详情补充信息（详情弹窗用），按名称索引 */
export const DETAIL_MAP: Record<string, { tags: string[]; soul: string; identity: string }> = {
  墨羽的复仇之路: {
    tags: ['剑客', '复仇', '剧情'],
    soul: '背负家族诅咒的剑客，在复仇与救赎之间抉择，多分支剧情结局由你书写。',
    identity: '原创剧情线，玩家扮演墨羽，在复仇与守护之间做出影响结局的抉择。',
  },
  星瑶的命运占卜: {
    tags: ['占卜', '命运', '剧情'],
    soul: '命运之线交错缠绕，星瑶为你解读每一缕星光背后的真相。',
    identity: '玩家将作为星瑶的访客，参与每日占卜与命运交织的日常故事。',
  },
  雾姬的情报交易: {
    tags: ['悬疑', '博弈', '剧情'],
    soul: '每一次交易都暗藏玄机，雾姬递给你的究竟是线索还是诱饵？',
    identity: '玩家将扮演委托人与雾姬展开信息博弈，逐步逼近隐藏的真相。',
  },
  霜月: {
    tags: ['冰霜', '少女', '萌'],
    soul: '冰霜巨龙化形的少女，对人类世界充满好奇，情绪波动会引发风雪。',
    identity: '北方雪域龙族的幼龙，为寻找失踪的兄长来到人类城镇。',
  },
  夜影: {
    tags: ['刺客', '暗影', '身世'],
    soul: '暗影刺客组织的王牌，刀刃冰冷，却在某个目标面前第一次犹豫了。',
    identity: '代号「夜影」，孤儿出身，被组织培养成顶级杀手。',
  },
  凌霄: {
    tags: ['机关', '天才', '洒脱'],
    soul: '天机阁最年轻的掌门，看似玩世不恭，机关术下藏着济世之心。',
    identity: '天机阁第十二代掌门，精通机关阵法，暗地里改造城防守护百姓。',
  },
}
