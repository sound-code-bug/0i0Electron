import { Check, Coins } from 'lucide-react'
import type { RechargePlan } from '../data'

/** 积分套餐网格 */
export default function PointsPlans({
  plans,
  loading = false,
  selected,
  onSelect,
}: {
  plans: RechargePlan[]
  loading?: boolean
  selected: string
  onSelect: (id: string) => void
}) {
  return (
    <section className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4 transition-colors">
      <div className="mb-4 flex items-center gap-1.5 text-xs font-medium text-(--color-text-secondary)">
        <Coins className="size-3.5 text-(--color-accent)" />
        选择充值套餐
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {loading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-lg bg-(--color-border)/30" />
            ))
          : plans.length === 0
            ? <p className="col-span-full py-4 text-center text-xs text-(--color-text-secondary)">暂无套餐</p>
            : plans.map((p) => {
                const active = p.id === selected
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelect(p.id)}
                    className={`relative cursor-pointer rounded-lg border p-3 text-center transition-all duration-200 ${
                      active
                        ? 'border-(--color-accent) bg-(--color-accent)/5 shadow-sm'
                        : 'border-(--color-border) hover:border-(--color-accent)/40 hover:bg-(--color-sidebar-hover)'
                    }`}
                  >
                    {p.tag && (
                      <span
                        className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          p.popular ? 'bg-(--color-accent) text-white' : 'bg-(--color-text-secondary) text-white'
                        }`}
                      >
                        {p.tag}
                      </span>
                    )}
                    {active && (
                      <span className="absolute right-2 top-2 flex size-4 items-center justify-center rounded-full bg-(--color-accent) text-white">
                        <Check className="size-2.5" />
                      </span>
                    )}
                    <div className={`text-lg font-semibold ${active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'}`}>
                      ¥{p.amount}
                    </div>
                    <div className="mt-1 text-[11px] text-(--color-text-secondary)">{p.points} 积分</div>
                    <div className={`mt-1 text-[11px] ${p.bonus > 0 ? 'font-medium text-(--color-accent)' : 'text-(--color-text-secondary)'}`}>
                      {p.bonus > 0 ? `+赠 ${p.bonus}` : '无赠送'}
                    </div>
                  </button>
                )
              })}
      </div>
    </section>
  )
}
