/** 兼容解包/未解包两种积分响应结构 */
function readPointsBalance(res: any): number {
  const value =
    res?.points ??
    res?.data?.points ??
    res?.data?.data?.points ??
    res?.balance ??
    null
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Coins, Crown } from 'lucide-react'
import BalanceCard from './components/BalanceCard'
import CustomRecharge from './components/CustomRecharge'
import OrderBar from './components/OrderBar'
import PayMethodPicker from './components/PayMethodPicker'
import PointsPlans from './components/PointsPlans'
import RechargeRecords from './components/RechargeRecords'
import VipPlanCard from './components/VipPlanCard'
import {
  RECHARGE_TABS,
  calcCustomPointsWithConfig,
  DEFAULT_CUSTOM_CONFIG,
  type CustomRechargeConfig,
  type PayMethodId,
  type RechargePlan,
  type RechargeRecord,
  type RechargeTab,
  type VipPlan,
} from './data'
import {
  getRechargeOptions,
  createRecharge,
  createCustomRecharge,
  getRechargeRecords,
  type RechargeRecordItem,
} from '@/services/api/client-points'
import type { PaymentMethodOption } from './components/PayMethodPicker'
import { AppPageShell } from '@/layout'
import { useAuthStore } from '@/stores/authStore'

/** 积分充值页：余额 / 记录 / 三种充值方式 / 支付 / 订单确认 */
/** 后端支付方式 → 展示文案 */
function payMethodLabel(method: string): string {
  if (method === 'wechat') return '微信'
  if (method === 'alipay') return '支付宝'
  return method
}

/** 后端充值记录 → 页面展示结构 */
function toViewRecords(items: RechargeRecordItem[]): RechargeRecord[] {
  return items.map((item) => ({
    id: String(item.id),
    time: item.created_at,
    method: payMethodLabel(item.payment_method),
    amount: item.amount,
    points: item.points,
    status: item.status === 'completed' ? 'success' : item.status === 'failed' ? 'failed' : 'pending',
  }))
}

/**
 * 解析充值套餐接口。
 *
 * 兼容三种返回：
 * - { status, info, data: { standalone, subscriptions, payment_methods } }
 * - { standalone, subscriptions, payment_methods }（响应拦截器已解包）
 * - { plans: [...] } / 直接数组
 */
function parseRechargeOptions(raw: unknown): {
  points: RechargePlan[]
  vip: VipPlan[]
  payments: PaymentMethodOption[]
  custom: null | CustomRechargeConfig
} {
  if (!raw) return { points: [], vip: [], payments: [], custom: null }

  const outer: any = raw
  const payload: any = outer?.data ?? outer
  const root: any =
    payload?.data && !Array.isArray(payload.data) ? payload.data : payload
  const directList: any[] | null = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : null

  const pickList = (...keys: string[]): any[] => {
    if (directList) return directList
    for (const key of keys) {
      if (Array.isArray(root?.[key])) return root[key]
    }
    return Array.isArray(root) ? root : []
  }

  const readId = (item: any) =>
    String(item?.id ?? item?.package_id ?? item?.key ?? '')
  const readName = (item: any) =>
    String(item?.label ?? item?.name ?? item?.title ?? '')
  const readPoints = (item: any) =>
    Number(item?.points ?? item?.coins ?? item?.point ?? 0)
  const readAmount = (item: any) =>
    Number(item?.amount ?? item?.price ?? item?.money ?? 0)
  const readDuration = (item: any) =>
    Number(item?.duration_days ?? item?.duration ?? item?.days ?? 0)
  const readDescription = (item: any) =>
    String(item?.description ?? item?.remark ?? item?.desc ?? '')
  const readBonus = (item: any) =>
    Number(item?.bonus_points ?? item?.bonus ?? 0)
  const readFeatures = (item: any): string[] =>
    Array.isArray(item?.features) ? item.features.filter(Boolean).map(String) : []

  const allPlans = pickList('standalone', 'plans', 'packages', 'points', 'options')
  const explicitSubs = pickList('subscriptions', 'vip', 'memberships', 'members')
  const standaloneList = allPlans.filter((item) => readDuration(item) <= 0)
  const subscriptionList = explicitSubs.length
    ? explicitSubs
    : allPlans.filter((item) => readDuration(item) > 0)

  const points: RechargePlan[] = standaloneList.map((item) => ({
    id: readId(item),
    amount: readAmount(item),
    points: Math.max(0, readPoints(item) - readBonus(item)),
    bonus: readBonus(item),
    tag: item.badge || undefined,
    description: readDescription(item) || undefined,
    originalAmount: item.original_amount != null ? Number(item.original_amount) : undefined,
    multiplier: item.multiplier != null ? Number(item.multiplier) : undefined,
    monthlyLimit: item.monthly_limit != null ? Number(item.monthly_limit) : undefined,
    models: item.applicable_models ? String(item.applicable_models) : undefined,
    features: readFeatures(item),
    footerNote: item.footer_note ? String(item.footer_note) : undefined,
  }))

  const vip: VipPlan[] = subscriptionList.map((item) => {
    const duration = readDuration(item)
    const amount = readAmount(item)
    return {
      id: readId(item),
      name: readName(item),
      duration: `${duration} 天`,
      price: amount,
      points: readPoints(item),
      monthlyPrice:
        duration > 0 ? Number((amount / (duration / 30)).toFixed(1)) : amount,
      save: 0,
      perks: [`到账 ${readPoints(item)} 积分`],
      tag: item.badge || undefined,
      popular: false,
      description: readDescription(item) || undefined,
      originalAmount: item.original_amount != null ? Number(item.original_amount) : undefined,
      multiplier: item.multiplier != null ? Number(item.multiplier) : undefined,
      monthlyLimit: item.monthly_limit != null ? Number(item.monthly_limit) : undefined,
      models: item.applicable_models ? String(item.applicable_models) : undefined,
      features: readFeatures(item),
      footerNote: item.footer_note ? String(item.footer_note) : undefined,
    }
  })

  const paymentRaw = pickList('payment_methods', 'payments', 'channels')
  const payments: PaymentMethodOption[] = paymentRaw.map((item: any) => ({
    id: String(item?.id ?? item?.value ?? ''),
    label: String(item?.label ?? item?.name ?? ''),
  }))

  const customRaw = root?.custom
  const custom: CustomRechargeConfig | null = customRaw
    ? {
        enabled: customRaw.enabled !== false,
        pointsPerYuan: Number(customRaw.points_per_yuan ?? 10),
        minAmount: Number(customRaw.min_amount ?? 1),
        maxAmount: Number(customRaw.max_amount ?? 10000),
        bonusRules:
          Array.isArray(customRaw.bonus_rules) && customRaw.bonus_rules.length
            ? customRaw.bonus_rules
            : DEFAULT_CUSTOM_CONFIG.bonusRules,
      }
    : null

  return { points, vip, payments, custom }
}

export default function RechargePage() {
  // ── 积分余额：与侧边栏共用 authStore 中的用户信息，避免两处数据不一致 ──
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo)
  const [points, setPoints] = useState(0)
  const [pointsLoading, setPointsLoading] = useState(true)

  const [optionsPayload, setOptionsPayload] = useState<unknown>(null)
  const parsedOptions = useMemo(() => parseRechargeOptions(optionsPayload), [optionsPayload])
  const pointsPlans = parsedOptions.points
  const vipPlans = parsedOptions.vip
  const payMethods = parsedOptions.payments
  const [plansLoading, setPlansLoading] = useState(true)


  // 套餐 / 支付方式变化时补齐默认选中项
  useEffect(() => {
    if (pointsPlans.length > 0) setSelectedPlan((current) => current || pointsPlans[0]!.id)
    if (vipPlans.length > 0) setSelectedVip((current) => current || vipPlans[0]!.id)
    if (payMethods.length > 0) setPayMethod((current) => current || payMethods[0]!.id)
  }, [pointsPlans, vipPlans, payMethods])

  useEffect(() => {
    if (parsedOptions.custom) setCustomConfig(parsedOptions.custom)
  }, [parsedOptions.custom])
  // ── 充值记录（API） ──
  const [records, setRecords] = useState<RechargeRecord[]>([])
  const [recordsLoading, setRecordsLoading] = useState(true)

  // ── 用户选择 ──
  const [tab, setTab] = useState<RechargeTab>('points')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [selectedVip, setSelectedVip] = useState('')
  const [customAmount, setCustomAmount] = useState('100')
  const [customConfig, setCustomConfig] = useState<CustomRechargeConfig>(DEFAULT_CUSTOM_CONFIG)
  const [payMethod, setPayMethod] = useState<PayMethodId>('')

  // ── 充值状态 ──
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)

  // ── 错误自动清除 ──
  useEffect(() => {
    if (!apiError) return
    const t = setTimeout(() => setApiError(null), 5000)
    return () => clearTimeout(t)
  }, [apiError])

  // ── 页面挂载：拉取积分、套餐、记录 ──
  useEffect(() => {
    let cancelled = false

    async function loadRechargeOptionsSafe() {
      let lastError: unknown = null
      // token 注入、页面初次挂载时可能偶发 401/网络抖动：最多重试 3 次
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          return await getRechargeOptions()
        } catch (error) {
          lastError = error
          await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)))
        }
      }
      console.warn('[recharge] load options failed', lastError)
      return null
    }

    async function loadData() {
      const [userInfo, optionsRes] = await Promise.all([
        fetchUserInfo(),
        loadRechargeOptionsSafe(),
      ])

      if (cancelled) return

      // 积分：直接读取与侧边栏相同的用户信息，保证两处显示一致
      if (userInfo) {
        setPoints(Number(userInfo.points) || 0)
      } else {
        setApiError('获取积分信息失败，请稍后重试')
      }
      setPointsLoading(false)

      if (optionsRes) {
        setOptionsPayload(optionsRes)
      } else {
        setOptionsPayload(null)
      }
      setPlansLoading(false)

      // 充值记录（独立请求，不阻塞主流程）
      try {
        const recordsRes = await getRechargeRecords()
        if (!cancelled && recordsRes.status === 200) {
          setRecords(toViewRecords(recordsRes.data.records))
        }
      } catch {
        // 记录加载失败不阻塞
      }
      if (!cancelled) setRecordsLoading(false)
    }

    loadData()
    return () => {
      cancelled = true
    }
  }, [fetchUserInfo])

  // ── 当前选中套餐 ──
  const plan = pointsPlans.find((p) => p.id === selectedPlan) ?? pointsPlans[0]
  const vip = vipPlans.find((v) => v.id === selectedVip) ?? vipPlans[0]
  // ── 自定义金额换算 ──
  const customNum = Math.min(Math.max(parseInt(customAmount, 10) || 0, 0), customConfig.maxAmount)
  const { base: customBase, bonus: customBonus, total: customTotal } =
    calcCustomPointsWithConfig(customNum, customConfig)

  /** 当前订单摘要 */
  const order =
    tab === 'vip' && vip
      ? { amount: vip.price, points: vip.points, note: `${vip.name} · ${vip.duration}`, planId: vip.id }
      : tab === 'custom'
        ? { amount: customNum, points: customTotal, note: '单独购买积分', planId: 'custom' }
        : plan
          ? { amount: plan.amount, points: plan.points + plan.bonus, note: '积分套餐', planId: plan.id }
          : { amount: 0, points: 0, note: '', planId: '' }

  const canPay =
    !!payMethod &&
    (tab === 'custom'
      ? customConfig.enabled && customNum > 0
      : !!order.planId)

  // ── 提交充值 ──
  const handleRecharge = useCallback(async () => {
    if (loading || !canPay) return
    setLoading(true)
    setError(null)
    setSuccessMsg(null)

    try {
      const res =
        tab === 'custom'
          ? await createCustomRecharge({
              amount: order.amount,
              payment_method: payMethod,
            })
          : await createRecharge({
              package_id: order.planId,
              payment_method: payMethod,
            })

      if (res.status === 200) {
        setPoints(readPointsBalance(res))
        // 同步刷新用户信息，让侧边栏「剩余积分」与新余额保持一致
        void fetchUserInfo()
        setSuccessMsg(
          `充值成功，到账 ${res.data.recharged_points} 积分，当前余额 ${res.data.points} 积分`,
        )
        // 刷新充值记录
        try {
          const recordsRes = await getRechargeRecords()
          if (recordsRes.status === 200) {
            setRecords(toViewRecords(recordsRes.data.records))
          }
        } catch {
          /* 记录刷新失败不阻塞 */
        }
        setTimeout(() => setSuccessMsg(null), 3000)
      } else {
        setError(res.info || '充值失败，请稍后重试')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg || '网络异常，请稍后重试')
    } finally {
      setLoading(false)
    }
  }, [loading, canPay, order, payMethod, tab, fetchUserInfo])

  return (
    <AppPageShell
      title="积分充值"
      description="充值积分或开通会员，查看支付记录"
      icon={Coins}
    >
      <div className="workspace-canvas flex min-h-full flex-col gap-4">
        {/* API 错误横幅 */}
        {apiError && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
            {apiError}
          </div>
        )}

        {/* 成功提示横幅 */}
        {successMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-3.5 py-2.5 text-xs text-(--color-accent) animate-page-enter">
            <BadgeCheck className="size-3.5 shrink-0" />
            {successMsg}
          </div>
        )}

        {/* 充值错误横幅 */}
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
            {error}
          </div>
        )}

        {/* 左右布局：左侧充值操作区 / 右侧充值记录 */}
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
          {/* 左栏：充值操作区 */}
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <BalanceCard points={points} loading={pointsLoading} />

            {/* 充值方式 Tab */}
            <div className="flex w-fit gap-1 rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-1 transition-colors">
              {RECHARGE_TABS.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-all duration-200 ${tab === key
                    ? 'bg-(--color-sidebar-hover) font-medium text-(--color-text-primary)'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                    }`}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* 积分套餐 */}
            {tab === 'points' && (
              <PointsPlans
                plans={pointsPlans}
                loading={plansLoading}
                selected={selectedPlan}
                onSelect={setSelectedPlan}
              />
            )}

            {/* 会员套餐 */}
            {tab === 'vip' && (
              <section className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4 transition-colors">
                <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-(--color-text-secondary)">
                  <Crown className="size-3.5 text-(--color-accent)" />
                  选择会员套餐，开通即到账积分
                </div>
                {vipPlans.length === 0 ? (
                  <p className="py-4 text-center text-xs text-(--color-text-secondary)">暂无会员套餐</p>
                ) : (
                  <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-3 sm:grid-cols-3">
                    {vipPlans.map((v) => (
                      <VipPlanCard
                        key={v.id}
                        plan={v}
                        active={v.id === selectedVip}
                        onClick={() => setSelectedVip(v.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 自定义充值 */}
            {tab === 'custom' && (
              <CustomRecharge
                amount={customAmount}
                onAmountChange={setCustomAmount}
                num={customNum}
                base={customBase}
                bonus={customBonus}
                total={customTotal}
              />
            )}

            {/* 支付方式 */}
            <PayMethodPicker methods={payMethods} selected={payMethod} onSelect={setPayMethod} />

            {/* 底部确认栏 */}
            <OrderBar
              tab={tab}
              vipName={vip?.name}
              order={order}
              loading={loading}
              disabled={!canPay}
              onRecharge={handleRecharge}
            />
          </div>

          {/* 右栏：充值记录 */}
          <aside className="w-full shrink-0 xl:sticky xl:top-5 xl:w-80 xl:self-start">
            <RechargeRecords records={records} loading={recordsLoading} />
          </aside>
        </div>
      </div>
    </AppPageShell>
  )
}








