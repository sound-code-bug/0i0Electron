import { useEffect, useState, useCallback } from 'react'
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
  calcCustomPoints,
  type PayMethodId,
  type RechargePlan,
  type RechargeRecord,
  type RechargeTab,
  type VipPlan,
} from './data'
import {
  getUserPoints,
  getRechargeOptions,
  createRecharge,
  getRechargeRecords,
  type RechargeRecordItem,
} from '@/services/api/client-points'
import type { PaymentMethodOption } from './components/PayMethodPicker'
import { AppPageShell } from '@/layout'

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

export default function RechargePage() {
  // ── 积分余额（API） ──
  const [points, setPoints] = useState(0)
  const [pointsLoading, setPointsLoading] = useState(true)

  const [pointsPlans, setPointsPlans] = useState<RechargePlan[]>([])
  const [vipPlans, setVipPlans] = useState<VipPlan[]>([])
  const [payMethods, setPayMethods] = useState<PaymentMethodOption[]>([])
  const [plansLoading, setPlansLoading] = useState(true)

  // ── 充值记录（API） ──
  const [records, setRecords] = useState<RechargeRecord[]>([])
  const [recordsLoading, setRecordsLoading] = useState(true)

  // ── 用户选择 ──
  const [tab, setTab] = useState<RechargeTab>('points')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [selectedVip, setSelectedVip] = useState('')
  const [customAmount, setCustomAmount] = useState('100')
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

    async function loadData() {
      const [pointsRes, optionsRes] = await Promise.all([
        getUserPoints().catch(() => null),
        getRechargeOptions().catch(() => null),
      ])

      if (cancelled) return

      // 积分
      if (pointsRes && pointsRes.status === 200) {
        setPoints(pointsRes.data.points)
      } else {
        setApiError('获取积分信息失败，请稍后重试')
      }
      setPointsLoading(false)

      if (optionsRes?.status === 200) {
        const options = optionsRes.data
        const nextPoints = options.standalone.map((item) => ({
          id: item.id,
          amount: item.amount,
          points: item.points,
          bonus: 0,
          tag: item.label || undefined,
        }))
        const nextVip = options.subscriptions.map((item) => ({
          id: item.id,
          name: item.label,
          duration: `${item.duration_days} 天`,
          price: item.amount,
          points: item.points,
          monthlyPrice: item.duration_days > 0
            ? Number((item.amount / (item.duration_days / 30)).toFixed(1))
            : item.amount,
          save: 0,
          perks: [`到账 ${item.points} 积分`],
          tag: item.badge || undefined,
          popular: false,
        }))
        setPointsPlans(nextPoints)
        setVipPlans(nextVip)
        setPayMethods(options.payment_methods)
        setSelectedPlan((current) => current || nextPoints[0]?.id || '')
        setSelectedVip((current) => current || nextVip[0]?.id || '')
        setPayMethod((current) => current || options.payment_methods[0]?.id || '')
      } else {
        setApiError('获取充值套餐失败，请稍后重试')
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
  }, [])

  // ── 当前选中套餐 ──
  const plan = pointsPlans.find((p) => p.id === selectedPlan) ?? pointsPlans[0]
  const vip = vipPlans.find((v) => v.id === selectedVip) ?? vipPlans[0]
  // ── 自定义金额换算 ──
  const customNum = Math.min(Math.max(parseInt(customAmount, 10) || 0, 0), 10000)
  const { base: customBase, bonus: customBonus, total: customTotal } = calcCustomPoints(customNum)

  /** 当前订单摘要 */
  const order =
    tab === 'vip' && vip
      ? { amount: vip.price, points: vip.points, note: `${vip.name} · ${vip.duration}`, planId: vip.id }
      : tab === 'custom'
        ? { amount: customNum, points: customTotal, note: '自定义充值暂未开放，请选择固定套餐', planId: '' }
        : plan
          ? { amount: plan.amount, points: plan.points + plan.bonus, note: '积分套餐', planId: plan.id }
          : { amount: 0, points: 0, note: '', planId: '' }

  const canPay = !!order.planId && !!payMethod

  // ── 提交充值 ──
  const handleRecharge = useCallback(async () => {
    if (loading || !canPay || !order.planId) return
    setLoading(true)
    setError(null)
    setSuccessMsg(null)

    try {
      const res = await createRecharge({
        package_id: order.planId,
        payment_method: payMethod,
      })

      if (res.status === 200) {
        setPoints(res.data.points)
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
  }, [loading, canPay, order, payMethod, tab])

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
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
