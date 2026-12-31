/** 兼容解包/未解包两种积分响应结构 */
function readPointsBalance(res: any): number | null {
  const value =
    res?.points ??
    res?.data?.points ??
    res?.data?.data?.points ??
    res?.balance ??
    null
  const number = Number(value)
  return value !== null && Number.isFinite(number) ? number : null
}
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BadgeCheck, Coins, ReceiptText } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import CheckoutPanel from './components/CheckoutPanel'
import CustomRecharge from './components/CustomRecharge'
import PointsPlans from './components/PointsPlans'
import QrPayModal from './components/QrPayModal'
import TrustAndFaq from './components/TrustAndFaq'
import VipPlanCard from './components/VipPlanCard'
import {
  RECHARGE_TABS,
  calcCustomPointsWithConfig,
  DEFAULT_CUSTOM_CONFIG,
  type CustomRechargeConfig,
  type PayMethodId,
  type RechargePlan,
  type RechargeTab,
  type VipPlan,
} from './data'
import {
  getRechargeOptions,
  getRechargeOrderStatus,
  getUserPoints,
  createRecharge,
  createCustomRecharge,
} from '@/services/api/client-points'
import type { PaymentMethodOption } from './components/PayMethodPicker'
import { AppPageShell } from '@/layout'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'
import type {} from '@/types/payment-window'

/** Electron 内打开支付窗口；Web 端回退到新标签页 */
function openPaymentWindow(url: string): void {
  if (window.paymentWindow?.open) {
    void window.paymentWindow.open(url)
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

/** 积分充值页：余额 / 三种充值方式 / 支付 / 订单确认 */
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
      days: duration,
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
  const navigate = useNavigate()
  // ── 积分余额：与对话页同一权威接口 getUserPoints（后端保证与线上一致），
  // 不再读 userInfo.points，避免两处来源不同导致显示不一致 ──
  const isLoggedIn = useAuthStore(selectIsLoggedIn)
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo)
  const [points, setPoints] = useState(0)
  const [pointsLoading, setPointsLoading] = useState(true)
  const [pointsUnavailable, setPointsUnavailable] = useState(false)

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
  // ── 用户选择 ──
  const [tab, setTab] = useState<RechargeTab>('points')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [selectedVip, setSelectedVip] = useState('')
  const [customAmount, setCustomAmount] = useState('100')
  const [customConfig, setCustomConfig] = useState<CustomRechargeConfig>(DEFAULT_CUSTOM_CONFIG)
  const [payMethod, setPayMethod] = useState<PayMethodId>('')
  const [pendingOrder, setPendingOrder] = useState<null | {
    payUrl: string
    outTradeNo: string
    points: number
    /** 本次应付金额（元）。弹窗以它为主视觉，积分退到副行 */
    amount: number
    /** 商品名称，弹窗里说明「买的是什么」 */
    note?: string
    /** 扫码支付：二维码内容，有值时在程序内展示，不跳收银台 */
    qrCode?: string
    /** 二维码用途提示（当面付 / H5 收银台） */
    qrHint?: string
    /** 二维码过期时间戳 */
    expiresAt?: number
    /** 扫码支付不可用时的原因（用于提示为什么退回收银台） */
    fallbackReason?: string
  }>(null)

  /** 二维码剩余秒数 */
  const [qrRemain, setQrRemain] = useState(0)
  const pollTimerRef = useRef<number | null>(null)

  // ── 充值状态 ──
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  // ── 页面挂载：拉取积分、套餐、记录 ──
  useEffect(() => {
    // 套餐列表公开：未登录也照常拉取展示；只有余额需登录，
    // 未登录不发积分请求，也不把「没登录」误报成积分服务不可用（无红条）。
    setPointsUnavailable(false)
    setPointsLoading(isLoggedIn)
    setPlansLoading(true)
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
      const [pointsRes, optionsRes] = await Promise.all([
        isLoggedIn ? getUserPoints().catch(() => null) : Promise.resolve(null),
        loadRechargeOptionsSafe(),
      ])

      if (cancelled) return

      // 积分：只认后端积分接口；不可用时明确报错并显示 --，不拿本地数据兜底。
      // 未登录不查余额、不报错，余额区显示登录引导。
      const balance =
        pointsRes && pointsRes.status === 200
          ? readPointsBalance(pointsRes)
          : null
      if (!isLoggedIn) {
        setPointsUnavailable(false)
      } else if (balance !== null) {
        setPoints(balance)
        setPointsUnavailable(false)
      } else {
        setPointsUnavailable(true)
      }
      setPointsLoading(false)

      if (optionsRes) {
        setOptionsPayload(optionsRes)
      } else {
        setOptionsPayload(null)
      }
      setPlansLoading(false)
    }

    loadData()
    return () => {
      cancelled = true
    }
  }, [fetchUserInfo, isLoggedIn])

  // ── 切回窗口时静默刷新套餐 ──
  // 后台改完「一句话说明 / 角标 / 价格」后，页面若不重新挂载就会一直显示旧数据
  // （套餐状态只在挂载时拉一次）。这里监听窗口重新获得焦点，静默重拉一次；
  // 不改 plansLoading，避免已经渲染好的卡片闪成骨架屏。
  useEffect(() => {
    let lastAt = 0

    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastAt < 5000) return
      lastAt = now
      getRechargeOptions()
        .then((res) => {
          if (res) setOptionsPayload(res)
        })
        .catch(() => {
          // 静默失败：保留当前已渲染的套餐，不影响支付
        })
    }

    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // ── 当前选中套餐 ──
  const plan = pointsPlans.find((p) => p.id === selectedPlan) ?? pointsPlans[0]
  const vip = vipPlans.find((v) => v.id === selectedVip) ?? vipPlans[0]
  // 三档会员到账积分一致，单价最低的一档自动标「最划算」，调价后标签跟着走
  const bestVipId = vipPlans.reduce<string>((best, item) => {
    if (!item.points || !item.price) return best
    const current = vipPlans.find((v) => v.id === best)
    const currentUnit = current ? current.price / current.points : Infinity
    return item.price / item.points < currentUnit ? item.id : best
  }, '')
  // ── 自定义金额换算 ──
  const customNum = Math.min(Math.max(parseInt(customAmount, 10) || 0, 0), customConfig.maxAmount)
  const { base: customBase, bonus: customBonus, total: customTotal } =
    calcCustomPointsWithConfig(customNum, customConfig)

  /** 当前订单摘要 */
  const order =
    tab === 'vip' && vip
      ? {
          amount: vip.price,
          points: vip.points,
          note: `${vip.name} · ${vip.duration}`,
          label: vip.name,
          bonus: 0,
          planId: vip.id,
        }
      : tab === 'custom'
        ? {
            amount: customNum,
            points: customTotal,
            note: '自定义充值',
            label: '自定义充值',
            bonus: customBonus,
            planId: 'custom',
          }
        : plan
          ? {
              amount: plan.amount,
              points: plan.points + plan.bonus,
              note: '积分充值',
              label: `${(plan.points + plan.bonus).toLocaleString()} 积分包`,
              bonus: plan.bonus,
              planId: plan.id,
            }
          : { amount: 0, points: 0, note: '', label: '', bonus: 0, planId: '' }

  const canPay =
    !!payMethod &&
    (tab === 'custom'
      ? customConfig.enabled && customNum > 0
      : !!order.planId)

  // ── 提交充值 ──
  const handleRecharge = useCallback(async () => {
    // 未登录可看套餐，点购买/充值才跳登录，不发下单请求
    if (!isLoggedIn) {
      navigate('/login')
      return
    }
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

      const payload: any = res.data
      if (res.status === 200 && payload?.pending_payment && payload?.qr_code) {
        // 扫码支付：二维码在程序内显示，用户用支付宝 App 扫，不打开任何窗口
        setPendingOrder({
          payUrl: '',
          outTradeNo: String(payload.out_trade_no ?? ''),
          points: Number(payload.recharged_points ?? 0) || order.points,
          amount: order.amount,
          note: order.note,
          qrCode: String(payload.qr_code),
          qrHint: payload?.qr_hint ? String(payload.qr_hint) : undefined,
          // 二维码展示 10 分钟倒计时；过期后一键重新生成
          expiresAt: Date.now() + 600 * 1000,
        })
        return
      }

      if (res.status === 200 && payload?.pending_payment && payload?.pay_url) {
        // 退回收银台：桌面网站支付，拉起支付页，客户端轮询支付结果
        setPendingOrder({
          payUrl: String(payload.pay_url),
          outTradeNo: String(payload.out_trade_no ?? ''),
          points: Number(payload.recharged_points ?? 0) || order.points,
          amount: order.amount,
          note: order.note,
          fallbackReason: payload?.fallback_reason
            ? String(payload.fallback_reason)
            : undefined,
        })
        openPaymentWindow(String(payload.pay_url))
        return
      }

      if (res.status === 200) {
        const nextPoints = readPointsBalance(res)
        if (nextPoints !== null) {
          setPoints(nextPoints)
          setPointsUnavailable(false)
        }
        // 同步刷新用户信息，让侧边栏「剩余积分」与新余额保持一致；
        // 同时广播给对话页，清掉「积分已用完 / 对话已暂停」状态。
        void fetchUserInfo()
        window.dispatchEvent(
          new CustomEvent('points-updated', {
            detail: { points: nextPoints ?? undefined },
          }),
        )
        setSuccessMsg(
          nextPoints !== null
            ? `充值成功，到账 ${res.data.recharged_points} 积分，当前余额 ${nextPoints} 积分`
            : `充值成功，到账 ${res.data.recharged_points} 积分`,
        )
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
  }, [isLoggedIn, navigate, loading, canPay, order, payMethod, tab, fetchUserInfo])

  // ── 支付宝支付结果轮询 ──
  useEffect(() => {
    if (!isLoggedIn || !pendingOrder) return
    let attempts = 0
    const tick = async () => {
      attempts += 1
      try {
        const res = await getRechargeOrderStatus(pendingOrder.outTradeNo)
        const status =
          (res as any)?.status ?? (res as any)?.data?.status ?? ''
        if (status === 'paid') {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current)
          setPendingOrder(null)
          const balance = await getUserPoints().catch(() => null)
          const nextPoints =
            balance && balance.status === 200
              ? readPointsBalance(balance)
              : null
          if (nextPoints !== null) {
            setPoints(nextPoints)
            setPointsUnavailable(false)
          }
          void fetchUserInfo()
          // 广播给对话页，清掉「积分已用完 / 对话已暂停」状态。
          window.dispatchEvent(
            new CustomEvent('points-updated', {
              detail: { points: nextPoints ?? undefined },
            }),
          )
          setSuccessMsg(`支付宝支付成功，到账 ${pendingOrder.points} 积分`)
          setTimeout(() => setSuccessMsg(null), 4000)
          return
        }
        if (status === 'closed' || status === 'expired') {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current)
          setPendingOrder(null)
          setError(status === 'expired' ? '订单已超时取消，请重新发起支付' : '订单已关闭，请重新发起支付')
        }
      } catch {
        // 继续轮询
      }
      if (attempts >= 150 && pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current)
        setPendingOrder(null)
        setError('暂未检测到支付结果，可稍后在「充值记录」中查看')
      }
    }
    void tick()
    pollTimerRef.current = window.setInterval(tick, 2000)
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current)
    }
  }, [isLoggedIn, pendingOrder, fetchUserInfo])

  // ── 二维码倒计时 ──
  useEffect(() => {
    if (!pendingOrder?.qrCode || !pendingOrder.expiresAt) {
      setQrRemain(0)
      return
    }
    const expiresAt = pendingOrder.expiresAt
    const tick = () =>
      setQrRemain(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [pendingOrder])

  const countdownText = useMemo(() => {
    const minutes = Math.floor(qrRemain / 60)
    const seconds = qrRemain % 60
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }, [qrRemain])

  return (
    <AppPageShell
      title="积分充值"
      description="充值积分或开通会员，按实际用量扣减"
      icon={Coins}
    >
      <div className="workspace-canvas flex w-full max-w-300 flex-col gap-5 pb-40">
        {/* 状态提示：统一放顶部，flex gap 保证彼此与主内容都有间距 */}
        {isLoggedIn && pointsUnavailable && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
            积分服务暂时不可用，请稍后重试
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-3.5 py-2.5 text-xs text-(--color-accent) animate-page-enter">
            <BadgeCheck className="size-3.5 shrink-0" />
            {successMsg}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
            {error}
          </div>
        )}

        {/* 等待支付宝支付（跳转收银台） */}
        {pendingOrder && !pendingOrder.qrCode && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-(--color-accent)/40 bg-(--color-accent)/10 px-3.5 py-2.5 text-xs text-(--color-accent)">
            <span className="size-1.5 animate-pulse rounded-full bg-(--color-accent)" />
            正在等待支付 ¥{pendingOrder.amount}
            {pendingOrder.points > 0 ? `（到账 ${pendingOrder.points.toLocaleString()} 积分）` : ''}
            ，完成后自动刷新…
            <button
              type="button"
              onClick={() => openPaymentWindow(pendingOrder.payUrl)}
              className="cursor-pointer underline underline-offset-2 hover:opacity-80"
            >
              重新打开收银台
            </button>
            <button
              type="button"
              onClick={() => setPendingOrder(null)}
              className="ml-auto cursor-pointer text-(--color-text-secondary) underline underline-offset-2 hover:text-(--color-text-primary)"
            >
              取消等待
            </button>
            {pendingOrder.fallbackReason && (
              <span className="w-full text-[10px] text-(--color-text-secondary)">
                扫码支付不可用（{pendingOrder.fallbackReason}），已切换到收银台
              </span>
            )}
          </div>
        )}

        {/* 扫码支付：二维码在程序内显示，不跳转支付宝 */}
        {pendingOrder?.qrCode && (
          <QrPayModal
            amount={pendingOrder.amount}
            points={pendingOrder.points}
            note={pendingOrder.note}
            qrCode={pendingOrder.qrCode}
            hint={pendingOrder.qrHint}
            outTradeNo={pendingOrder.outTradeNo}
            countdown={countdownText}
            expired={!!pendingOrder.expiresAt && pendingOrder.expiresAt <= Date.now()}
            onClose={() => setPendingOrder(null)}
            onRegenerate={() => {
              setPendingOrder(null)
              void handleRecharge()
            }}
          />
        )}

        {/* ① 账户概览：页面标题 + 余额锚点（原顶栏无 H1、余额只是 11px 小徽标） */}
        <section className="relative overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) px-5 py-5 sm:px-6 sm:py-6">
          <div
            className="pointer-events-none absolute -right-20 -top-28 size-72 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--color-accent)_16%,transparent),transparent_70%)]"
            aria-hidden
          />
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div className="min-w-0">
              <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-(--color-accent)">
                Credits
              </p>
              <h1 className="m-0 mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-(--color-text-primary)">
                积分充值
              </h1>
              <p className="m-0 mt-1 text-[12px] leading-5 text-(--color-text-secondary)">
                充值积分或开通会员，按实际用量扣减
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {['按量计费，不订阅也能用', '积分余额永久有效', '支付成功即时到账'].map((text) => (
                  <span
                    key={text}
                    className="rounded-full border border-(--color-border) bg-(--color-bg-primary)/70 px-2 py-0.5 text-[10px] text-(--color-text-secondary)"
                  >
                    {text}
                  </span>
                ))}
              </div>
            </div>

            {/* 当前余额：全页最大的数字，选中套餐后实时给出「充值后」预览 */}
            <div className="flex w-[248px] shrink-0 flex-col gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--color-accent)_28%,var(--color-border))] bg-[color-mix(in_srgb,var(--color-accent)_7%,var(--color-bg-primary))] px-4 py-3.5 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-(--color-text-secondary)">
                  当前积分余额
                </span>
                <Coins className="size-4 text-(--color-accent)" />
              </div>
              <div className="flex items-baseline gap-1.5">
                {!isLoggedIn ? (
                  <span className="text-[18px] font-semibold leading-none tracking-tight text-(--color-accent)">
                    登录后查看
                  </span>
                ) : pointsLoading ? (
                  <span className="h-8 w-28 animate-pulse rounded-md bg-(--color-border)/60" />
                ) : (
                  <>
                    <span className="text-[30px] font-semibold leading-none tabular-nums tracking-tight text-(--color-accent)">
                      {pointsUnavailable ? '--' : points.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-(--color-text-secondary)">积分</span>
                  </>
                )}
              </div>
              {isLoggedIn && order.amount > 0 && !pointsLoading && !pointsUnavailable && (
                <p className="m-0 text-[10.5px] text-(--color-text-secondary)">
                  充值后共{' '}
                  <span className="font-medium tabular-nums text-(--color-text-primary)">
                    {(points + order.points).toLocaleString()}
                  </span>{' '}
                  积分
                </p>
              )}
              <button
                type="button"
                onClick={() => navigate(isLoggedIn ? '/recharge/records' : '/login')}
                className="flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 text-[11.5px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/45 hover:text-(--color-text-primary)"
              >
                <ReceiptText className="size-3.5" />
                充值记录
              </button>
            </div>
          </div>
        </section>

        {/* ② 充值方式切换 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-fit gap-0.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-1">
            {RECHARGE_TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[12px] transition-colors duration-150 ${
                  tab === key
                    ? 'bg-(--color-sidebar-active) font-medium text-(--color-sidebar-active-text)'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-(--color-text-secondary)">
            {tab === 'vip'
              ? '开通即到账 · 到期转存 50%'
              : tab === 'custom'
                ? `1 元 = ${customConfig.pointsPerYuan} 积分`
                : '一次性到账 · 余额永久有效'}
          </span>
        </div>

        {/* ③ 套餐选择（去掉右侧结算栏后获得全宽，卡片可排到 4 列） */}
        {tab === 'points' && (
          <PointsPlans
            plans={pointsPlans}
            loading={plansLoading}
            selected={selectedPlan}
            onSelect={setSelectedPlan}
          />
        )}

        {tab === 'vip' && (
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="m-0 text-[14px] font-semibold text-(--color-text-primary)">
                选择会员套餐
              </h2>
              <span className="text-[11px] text-(--color-text-secondary)">
                开通即到账 · 到期转存 50%
              </span>
            </div>
            {vipPlans.length === 0 ? (
              <p className="m-0 rounded-xl border border-dashed border-(--color-border) px-4 py-8 text-center text-xs text-(--color-text-secondary)">
                暂无会员套餐
              </p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
                {vipPlans.map((plan) => (
                  <VipPlanCard
                    key={plan.id}
                    plan={plan}
                    active={plan.id === selectedVip}
                    onClick={() => setSelectedVip(plan.id)}
                    fallbackBadge={plan.id === bestVipId ? '最划算' : undefined}
                  />
                ))}
              </div>
            )}
            <p className="mt-3 text-[10.5px] leading-4 text-(--color-text-secondary)">
              三档会员到账积分与权益一致，区别只在有效期与总价：买得越久越省。
            </p>
          </section>
        )}

        {tab === 'custom' && (
          <CustomRecharge
            amount={customAmount}
            onAmountChange={setCustomAmount}
            num={customNum}
            base={customBase}
            bonus={customBonus}
            total={customTotal}
            pointsPerYuan={customConfig.pointsPerYuan}
          />
        )}

        {/* ④ 保障说明 + 常见问题：辅助信息统一后置 */}
        <TrustAndFaq />

        {/* ⑤ 吸底结算条：横向排布、页面滚动时常驻可见 */}
        <div className="sticky bottom-0 z-20">
          <CheckoutPanel
            balance={points}
            balanceLoading={!isLoggedIn || pointsLoading || pointsUnavailable}
            tab={tab}
            vipName={vip?.name}
            order={order}
            methods={payMethods}
            selectedMethod={payMethod}
            onSelectMethod={setPayMethod}
            loading={loading}
            disabled={isLoggedIn ? !canPay : false}
            guest={!isLoggedIn}
            onRecharge={handleRecharge}
          />
        </div>
      </div>
    </AppPageShell>
  )
}