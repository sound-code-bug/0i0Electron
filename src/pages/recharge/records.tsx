import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Coins, ReceiptText } from 'lucide-react'
import { AppPageShell } from '@/layout'
import RechargeRecords from './components/RechargeRecords'
import {
  getRechargeRecords,
  getUserPoints,
  type RechargeRecordItem,
} from '@/services/api/client-points'
import type { RechargeRecord } from './data'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'
import { LoginRequiredState } from '@/components/ui/empty-state'

/** 后端充值记录 → 页面展示结构 */
function toViewRecords(items: RechargeRecordItem[]): RechargeRecord[] {
  const methodLabel = (method: string) => {
    if (method === 'wechat') return '微信'
    if (method === 'alipay') return '支付宝'
    return method
  }
  return items.map((item) => ({
    id: String(item.id),
    time: item.created_at,
    method: methodLabel(item.payment_method),
    amount: item.amount,
    points: item.points,
    status:
      item.status === 'completed'
        ? 'success'
        : item.status === 'failed'
          ? 'failed'
          : 'pending',
  }))
}

/** 充值记录独立页：从充值页或「个人中心」进入 */
export default function RechargeRecordsPage() {
  const navigate = useNavigate()
  const isLoggedIn = useAuthStore(selectIsLoggedIn)
  const [records, setRecords] = useState<RechargeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [points, setPoints] = useState<number | null>(null)

  useEffect(() => {
    if (!isLoggedIn) { setLoading(false); return }
    setLoading(true)
    let cancelled = false
    async function load() {
      const [recordsRes, pointsRes] = await Promise.all([
        getRechargeRecords().catch(() => null),
        getUserPoints().catch(() => null),
      ])
      if (cancelled) return

      const list =
        recordsRes?.data?.records ??
        (recordsRes as any)?.records ??
        []
      if (Array.isArray(list)) {
        setRecords(toViewRecords(list))
      }
      const balance =
        (pointsRes as any)?.points ??
        (pointsRes as any)?.data?.points ??
        null
      if (balance != null) setPoints(Number(balance))
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [isLoggedIn])

  const stats = useMemo(() => {
    const success = records.filter((item) => item.status === 'success')
    return {
      count: success.length,
      totalPoints: success.reduce((sum, item) => sum + item.points, 0),
      totalAmount: success.reduce((sum, item) => sum + item.amount, 0),
    }
  }, [records])

  if (!isLoggedIn) {
    return (
      <AppPageShell
        header
        title="充值记录"
        description="查看套餐购买、自定义充值到账与支付记录"
        icon={ReceiptText}
      >
        <div className="mx-auto w-full max-w-[980px] px-6 py-10 sm:px-8">
          <LoginRequiredState />
        </div>
      </AppPageShell>
    )
  }

  return (
    <AppPageShell
      title="充值记录"
      description="查看套餐购买、自定义充值到账与支付记录"
      icon={ReceiptText}
      actions={
        <button
          type="button"
          onClick={() => navigate('/recharge')}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 text-xs text-(--color-text-secondary) transition-colors hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-3.5" />
          去充值
        </button>
      }
    >
      <div className="mx-auto flex min-h-full w-full max-w-[980px] flex-col gap-6 px-6 py-8 sm:px-8 lg:py-10">
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary) p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-(--color-text-secondary)">
                当前积分余额
              </span>
              <Coins className="size-3.5 text-(--color-accent)" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-(--color-text-primary)">
              {points ?? '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary) p-5">
            <span className="text-[11.5px] text-(--color-text-secondary)">
              累计到账积分
            </span>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-(--color-text-primary)">
              {stats.totalPoints}
            </p>
          </div>
          <div className="rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary) p-5">
            <span className="text-[11.5px] text-(--color-text-secondary)">
              累计充值金额
            </span>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-(--color-text-primary)">
              ¥{stats.totalAmount.toFixed(2)}
            </p>
          </div>
        </section>

        <RechargeRecords records={records} loading={loading} />
      </div>
    </AppPageShell>
  )
}
