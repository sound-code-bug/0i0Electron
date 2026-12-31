/**
 * 客户端积分 & 充值 API。
 *
 * 对应后端路由（除套餐列表公开外，其余需要 customerAuth token）：
 * - GET    /client/user/points        当前积分概览
 * - GET    /client/recharge/options   充值套餐列表（公开，未登录可看）
 * - POST   /client/recharge/create    创建模拟充值订单
 * - GET    /client/recharge/records   充值记录列表
 * - POST   /client/points/deduct      手动扣减积分
 * - GET    /client/points/deductions  积分消耗记录
 */
import { get, post, put } from '@/utils/request'

/**
 * 客户端 API 统一响应格式。
 * 后端 /api/v1/client/* 路由组使用 $this->result(status, info, data) 返回，
 * 与标准 { code, message, data } 不同，此处单独定义。
 */
interface ClientResponse<T = unknown> {
  status: number
  info: string
  data: T
}

/** ── 积分概览 ── */

export interface PointsOverview {
  /** 当前积分余额 */
  points: number
  /** 累计充值积分 */
  total_recharged: number
  /** 累计消耗积分 */
  total_consumed: number
  /** 用户名 */
  username: string
  /** token 与积分兑换比例：100 tokens = 1 积分 */
  exchange_rate: number
}

/** 获取当前用户积分概览 */
export function getUserPoints(): Promise<ClientResponse<PointsOverview>> {
  return get('/client/user/points')
}

/** ── 用户简要资料（ProfileHeader 组件用） ── */

export interface UserProfile {
  /** 用户 ID（可复制） */
  id: string
  /** 唯一标识 uid */
  uid?: string
  /** 昵称 */
  name: string
  /** 头像 URL */
  avatar: string
  /** 是否 VIP */
  vip: boolean
  /** 会员到期时间 */
  expire_at: string
  /** 当前积分余额 */
  points: number
  /** 积分过期时间 */
  points_expire_at: string
  /** 用户标签（暂无数据时返回 []） */
  tags: string[]
  /** 注册时间 */
  register_at: string
  /** 最近登录时间 */
  last_login_at: string
}

/** 获取用户简要资料（昵称/ID/Vip/积分/到期时间/标签） */
export function getUserProfile(): Promise<ClientResponse<UserProfile>> {
  return get('/client/user/profile')
}

/** 更新用户标签（全量替换） */
export function updateUserTags(tags: string[]): Promise<ClientResponse<{ tags: string[] }>> {
  return put('/client/user/tags', { tags })
}

/** ── 充值套餐 ── */

/** 单独积分包 */
export interface RechargeStandaloneOption {
  id: string
  label: string
  points: number
  amount: number
  badge?: string | null
  description?: string
}

/** 订阅套餐（会员） */
export interface RechargeSubscriptionOption {
  id: string
  label: string
  points: number
  duration_days: number
  amount: number
  badge?: string | null
  description?: string
}

/** 自定义充值（单独购买积分）配置，由后台配置 */
export interface RechargeCustomConfig {
  enabled: boolean
  points_per_yuan: number
  min_amount: number
  max_amount: number
  bonus_rules: { threshold: number; percent: number }[]
}

/** 充值套餐列表响应（后端返回 subscriptions / standalone / payment_methods） */
export interface RechargeOptionsPayload {
  subscriptions: RechargeSubscriptionOption[]
  standalone: RechargeStandaloneOption[]
  payment_methods: { id: string; label: string }[]
  custom?: RechargeCustomConfig
}

/** 获取充值套餐列表（公开接口：未登录可看，skipAuth 避免被登录失效锁存短路） */
export function getRechargeOptions(): Promise<ClientResponse<RechargeOptionsPayload>> {
  return get('/client/recharge/options', undefined, { repeatable: true, skipAuth: true })
}

/** ── 创建充值订单 ── */

export interface CreateRechargeParams {
  /** 套餐 ID（sub_monthly / points_100 等） */
  package_id: string
  /** 支付方式：wechat / alipay */
  payment_method: string
}

export interface RechargeResult {
  /** 充值后的积分余额 */
  points: number
  /** 本次到账积分 */
  recharged_points: number
  /** 套餐类型：standalone / subscription */
  package_type: string
  /** 支付方式 */
  payment_method: string
  /** 需要跳转支付宝收银台时返回 */
  pending_payment?: boolean
  out_trade_no?: string
  pay_url?: string
}

/** 支付订单状态（轮询用） */
export interface RechargeOrderStatus {
  out_trade_no: string
  status: 'pending' | 'paid' | 'closed' | string
  points: number
  recharged_points: number
  paid_at?: string | null
}

/** 查询支付宝订单支付状态 */
export function getRechargeOrderStatus(outTradeNo: string): Promise<ClientResponse<RechargeOrderStatus>> {
  return get(`/client/recharge/order/${encodeURIComponent(outTradeNo)}`)
}

/** 创建模拟充值订单 */
export function createRecharge(params: CreateRechargeParams): Promise<ClientResponse<RechargeResult>> {
  return post('/client/recharge/create', params)
}

/** 单独购买积分：按金额充值（10 积分/元，满额有赠送） */
export function createCustomRecharge(params: {
  amount: number
  payment_method: string
}): Promise<ClientResponse<RechargeResult>> {
  return post('/client/recharge/custom', params)
}

/** ── 充值记录 ── */

export interface RechargeRecordItem {
  id: string | number
  /** 到账积分 */
  points: number
  /** 支付金额（元，模拟为 0） */
  amount: number
  /** 状态：completed / failed / pending */
  status: string
  package_type?: string | null
  duration_days?: number | null
  /** 支付方式：wechat / alipay */
  payment_method: string
  remark?: string | null
  /** 创建时间 */
  created_at: string
}

/** 获取充值记录列表（后端返回 { records: [...] }） */
export function getRechargeRecords(): Promise<ClientResponse<{ records: RechargeRecordItem[] }>> {
  return get('/client/recharge/records')
}

/** ── 手动扣减积分 ── */

export interface DeductPointsParams {
  /** 扣减积分数 */
  points: number
  /** 扣减原因 */
  reason: string
}

export interface DeductResult {
  /** 扣减后的积分余额 */
  balance: number
  /** 本次扣减记录 */
  record: {
    id: string
    time: string
    points: number
    reason: string
  }
}

/** 执行手动扣减积分 */
export function deductPoints(params: DeductPointsParams): Promise<ClientResponse<DeductResult>> {
  return post('/client/points/deduct', params)
}

/** ── 积分消耗记录 ── */

export interface DeductionRecordItem {
  id: string | number
  /** 消耗的 token 数 */
  tokens_used: number
  /** 扣减积分数 */
  points_consumed: number
  /** 创建时间 */
  created_at: string
}

/** 获取积分消耗记录（后端返回 { records: [...] }） */
export function getDeductionRecords(): Promise<ClientResponse<{ records: DeductionRecordItem[] }>> {
  return get('/client/points/deductions')
}

/** ── 个人中心（概览 / 使用统计 / 使用历史） ── */

export interface UserOverview {
  points: number
  total_recharged: number
  total_consumed: number
  total_agents: number
  published_agents: number
  reviewing_agents: number
  failed_agents: number
  conversation_count: number
  total_messages: number
  total_tokens: number
}

export interface StatsPoint {
  label: string
  value: number
  /** 该点对应的自然日（Y-m-d），用于跨周对齐/去重 */
  date?: string
}

export interface UsageStats {
  overview: {
    total_use: number
    total_messages: number
    total_tokens: number
    points_consumed: number
  }
  use_series: StatsPoint[]
  token_series: StatsPoint[]
  consume_series: StatsPoint[]
  agent_use_rank: { name: string; value: number }[]
}

export interface UsageHistoryItem {
  agent_id: number
  name: string
  icon: string
  category?: number | string | null
  use_count: number
  total_tokens: number
  last_used_at: string | null
}

/** 个人中心概览 */
export function getUserOverview(): Promise<ClientResponse<UserOverview>> {
  return get('/client/user/overview')
}

/** 使用统计（range: day / week / month） */
export function getUsageStats(range: string): Promise<ClientResponse<UsageStats>> {
  return get('/client/user/usage-stats', { range })
}

/** 使用历史（按智能体聚合） */
export function getUsageHistory(): Promise<ClientResponse<{ records: UsageHistoryItem[] }>> {
  return get('/client/user/history')
}