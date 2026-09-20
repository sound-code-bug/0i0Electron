import { Coins, Crown, PencilLine } from 'lucide-react'

/** 积分套餐 */
export interface RechargePlan {
  id: string
  amount: number
  points: number
  bonus: number
  tag?: string
  popular?: boolean
}

/** 会员套餐（月包 / 季包 / 年包） */
export interface VipPlan {
  id: string
  name: string
  duration: string
  price: number
  points: number
  monthlyPrice: number
  save: number
  perks: string[]
  tag?: string
  popular?: boolean
}

/** 自定义充值 */
export const QUICK_AMOUNTS = [50, 100, 200, 500]
export const CUSTOM_MIN = 1
export const CUSTOM_MAX = 10000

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
  /** 套餐 ID（用于提交充值 API） */
  planId?: string
}
