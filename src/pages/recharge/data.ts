import { Coins, Crown, PencilLine } from 'lucide-react'

/** 积分套餐 */
export interface RechargePlan {
  id: string
  amount: number
  points: number
  bonus: number
  tag?: string
  popular?: boolean
  /** 后台配置的备注，展示在卡片上 */
  description?: string
  originalAmount?: number
  multiplier?: number
  monthlyLimit?: number
  models?: string
  features?: string[]
  footerNote?: string
}

/** 会员套餐（月包 / 季包 / 年包） */
export interface VipPlan {
  id: string
  name: string
  duration: string
  /** 时长天数（价格换算每日成本用） */
  days: number
  price: number
  points: number
  monthlyPrice: number
  save: number
  perks: string[]
  tag?: string
  popular?: boolean
  /** 后台配置的备注，展示在卡片上 */
  description?: string
  originalAmount?: number
  multiplier?: number
  monthlyLimit?: number
  models?: string
  features?: string[]
  footerNote?: string
}

/** 自定义充值 */
export const QUICK_AMOUNTS = [50, 100, 200, 500]
export const CUSTOM_MIN = 1
export const CUSTOM_MAX = 10000

/**
 * 每 1 积分的单价文案，例如 ¥0.0083。
 * 套餐价格普遍在 0.004–0.01 元/积分区间，固定两位小数会全部显示成 ¥0.01，
 * 所以按量级动态保留位数。
 */
export function unitPriceText(amount: number, points: number): string {
  if (!Number.isFinite(amount) || !Number.isFinite(points) || points <= 0) return ''
  return `¥${Number.parseFloat((amount / points).toFixed(4))}`
}

/** 会员每日成本文案，例如 ¥1.30/天 */
export function perDayText(price: number, days: number): string {
  if (!Number.isFinite(price) || !Number.isFinite(days) || days <= 0) return ''
  return `¥${(price / days).toFixed(2)}/天`
}

/**
 * 折算「一轮对话」的积分成本。
 * 取实测均值：剧情约 5.3 积分/轮、角色约 3.9 积分/轮，统一按 5 计，
 * 让「积分」这个抽象单位变成用户能判断的「能聊多久」。
 */
export const POINTS_PER_ROUND = 5

/** 「约 1,320 轮」文案；不足 1 轮返回空串 */
export function roundsText(points: number): string {
  if (!Number.isFinite(points) || points <= 0) return ''
  const rounds = Math.floor(points / POINTS_PER_ROUND)
  if (rounds < 1) return ''
  return `约 ${rounds.toLocaleString()} 轮`
}

/**
 * 一天的积分消耗：重剧情用户每天约 30–35 轮，按 5 积分/轮取 170。
 * 用来把「积分」再折算成「能玩多久」，比单看轮数更有时间感。
 */
export const POINTS_PER_DAY = 170

/** 「约 18 天 / 约 5 个月」文案；超过 60 天自动换成月，避免出现「约 152 天」 */
export function durationText(points: number): string {
  if (!Number.isFinite(points) || points <= 0) return ''
  const days = points / POINTS_PER_DAY
  if (days < 1) return '不足 1 天'
  if (days < 45) return `约 ${Math.round(days)} 天`
  const months = days / 30
  if (months < 12) return `约 ${Math.round(months)} 个月`
  return `约 ${(days / 365).toFixed(1)} 年`
}

/** 赠送比例，例如 +8%；无赠送返回空串 */
export function bonusPercentText(bonus: number, points: number): string {
  if (!Number.isFinite(bonus) || !Number.isFinite(points)) return ''
  if (bonus <= 0 || points <= 0) return ''
  return `+${Math.round((bonus / points) * 100)}%`
}

/** 充值页套餐卡片数据 */
export interface RechargePackage {
  id: string
  coins: number
  bonus: number
  price: number
  originalPrice?: number
  tag?: string
  popular?: boolean
}

/** 自定义金额换算：到账积分 = 金额×10，达到门槛额外赠送 */
export function calcCustomPoints(amount: number): { base: number; bonus: number; total: number } {
  const clamped = Math.min(Math.max(amount || 0, 0), CUSTOM_MAX)
  const base = clamped * 10
  const bonus = clamped >= 100 ? Math.floor(base * 0.1) : clamped >= 50 ? Math.floor(base * 0.05) : 0
  return { base, bonus, total: base + bonus }
}

/** 自定义充值规则（后台可配，客户端按此计算展示金额） */
export interface CustomRechargeConfig {
  enabled: boolean
  pointsPerYuan: number
  minAmount: number
  maxAmount: number
  bonusRules: { threshold: number; percent: number }[]
}

export const DEFAULT_CUSTOM_CONFIG: CustomRechargeConfig = {
  enabled: true,
  pointsPerYuan: 10,
  minAmount: CUSTOM_MIN,
  maxAmount: CUSTOM_MAX,
  bonusRules: [
    { threshold: 50, percent: 5 },
    { threshold: 100, percent: 10 },
  ],
}

/** 按后台配置计算自定义充值积分：基础 + 达到的最高档位赠送 */
export function calcCustomPointsWithConfig(
  amount: number,
  config: CustomRechargeConfig,
): { base: number; bonus: number; total: number } {
  const clamped = Math.min(
    Math.max(amount || 0, 0),
    Math.max(0, config.maxAmount || CUSTOM_MAX),
  )
  const base = Math.floor(clamped * Math.max(0, config.pointsPerYuan))
  const percent = [...config.bonusRules]
    .sort((a, b) => b.threshold - a.threshold)
    .find((rule) => clamped >= rule.threshold)?.percent ?? 0
  const bonus = Math.floor((base * percent) / 100)
  return { base, bonus, total: base + bonus }
}

export type PayMethodId = string

/** 充值记录 */
export interface RechargeRecord {
  id: string
  time: string
  method: string
  amount: number
  points: number
  status: 'success' | 'pending' | 'failed'
}

export const STATUS_META: Record<RechargeRecord['status'], { label: string; className: string }> = {
  success: { label: '成功', className: 'bg-(--color-accent)/10 text-(--color-accent)' },
  pending: { label: '处理中', className: 'bg-amber-500/10 text-amber-500' },
  failed: { label: '失败', className: 'bg-red-500/10 text-red-500' },
}

/** 充值方式 Tab */
export const RECHARGE_TABS = [
  { key: 'points', label: '积分充值', icon: Coins },
  { key: 'vip', label: '会员套餐', icon: Crown },
  { key: 'custom', label: '自定义充值', icon: PencilLine },
] as const

export type RechargeTab = (typeof RECHARGE_TABS)[number]['key']

/** 当前订单摘要 */
export interface OrderSummary {
  amount: number
  points: number
  note: string
  /** 结算栏里展示的商品名，例如「3,200 积分包」「月卡」 */
  label?: string
  /** 其中赠送的积分（积分包才有） */
  bonus?: number
  /** 套餐 ID（用于提交充值 API） */
  planId?: string
}
