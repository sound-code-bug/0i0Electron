import { Coins, Gift, ShieldCheck, Sparkles } from 'lucide-react'

/** 余额卡：当前积分 + 充值权益 */
export default function BalanceCard({ points, loading = false }: { points: number; loading?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-5 transition-colors">
      <div className="flex items-center gap-1.5 text-xs text-(--color-text-secondary)">
        <Coins className="size-4 text-(--color-accent)" />
        当前积分余额
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        {loading ? (
          <div className="h-10 w-28 animate-pulse rounded-lg bg-(--color-border)/40" />
        ) : (
          <>
            <span className="text-3xl font-semibold tracking-tight text-(--color-accent)">
              {points.toLocaleString()}
            </span>
            <span className="text-xs text-(--color-text-secondary)">积分</span>
          </>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { icon: <Gift className="size-3" />, text: '充值赠积分' },
          { icon: <Sparkles className="size-3" />, text: '永久有效' },
          { icon: <ShieldCheck className="size-3" />, text: '安全支付' },
        ].map(({ icon, text }) => (
          <span
            key={text}
            className="flex items-center gap-1 rounded-md bg-(--color-sidebar-hover) px-2.5 py-1 text-[10px] text-(--color-text-secondary)"
          >
            <span className="text-(--color-accent)">{icon}</span>
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
