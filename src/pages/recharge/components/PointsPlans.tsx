import { Check, Coins } from 'lucide-react'
import type { RechargePlan } from '../data'

/** 积分套餐网格：统一卡片高度与按钮位置 */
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
      <div className="grid auto-rows-fr grid-cols-3 items-stretch gap-4 sm:grid-cols-3 xl:grid-cols-3">
        {loading
          ? Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-[420px] animate-pulse rounded-xl bg-(--color-border)/30" />
            ))
          : plans.length === 0
            ? <p className="col-span-full py-4 text-center text-xs text-(--color-text-secondary)">暂无套餐</p>
            : plans.map((p) => {
                const active = p.id === selected
                const total = p.points + p.bonus
                const saved =
                  p.originalAmount && p.originalAmount > p.amount
                    ? Number((p.originalAmount - p.amount).toFixed(2))
                    : 0
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelect(p.id)}
                    className={`relative flex h-full cursor-pointer flex-col rounded-xl border p-4 text-left transition-all duration-200 ${
                      active
                        ? 'border-(--color-accent) bg-(--color-accent)/5 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.25)]'
                        : 'border-(--color-border) hover:border-(--color-accent)/40 hover:bg-(--color-sidebar-hover)'
                    }`}
                  >
                    {active && (
                      <span className="absolute right-3 top-3 flex size-4 items-center justify-center rounded-full bg-(--color-accent) text-white">
                        <Check className="size-2.5" />
                      </span>
                    )}

                    {/* 角标：固定高度，保证标题起点一致 */}
                    <div className="flex h-5 items-center">
                      {p.tag && (
                        <span className="inline-flex rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[10px] font-medium text-(--color-accent)">
                          {p.tag}
                        </span>
                      )}
                    </div>

                    {/* 标题：固定两行高度 */}
                    <div className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-(--color-text-primary)">
                      {total} 积分
                    </div>

                    {/* 价格区：固定高度，划线价占位 */}
                    <div className="mt-1 flex h-14 flex-col justify-end">
                      <div className="flex items-baseline gap-1.5">
                        <span
                          className={`text-2xl font-semibold tracking-tight ${
                            active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'
                          }`}
                        >
                          ¥{p.amount}
                        </span>
                        <span className="text-[11px] text-(--color-text-secondary)">
                          / 一次性
                        </span>
                      </div>
                      <div className="h-[15px] text-[11px] text-(--color-text-secondary)">
                        {p.originalAmount && p.originalAmount > p.amount ? (
                          <span className="line-through">¥{p.originalAmount}</span>
                        ) : null}
                      </div>
                    </div>

                    {/* 优惠区：固定两行 */}
                    <div className="mt-2 flex min-h-[3.25rem] flex-col justify-center gap-0.5 rounded-lg bg-(--color-accent)/8 px-2.5 py-2 text-[11px] leading-4 text-(--color-accent)">
                      <div>{saved > 0 ? `比原价省 ¥${saved}` : `到账 ${total} 积分`}</div>
                      <div>{p.bonus > 0 ? `额外赠送 ${p.bonus} 积分` : '余额永久有效'}</div>
                    </div>

                    {/* 信息行：固定三条，缺省用 — 占位 */}
                    <dl className="mt-3 space-y-1.5 border-t border-(--color-border) pt-3 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="shrink-0 text-(--color-text-secondary)">备注</dt>
                        <dd className="truncate font-medium text-(--color-text-primary)" title={p.description}>
                          {p.description || '—'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="shrink-0 text-(--color-text-secondary)">月限额</dt>
                        <dd className="truncate font-medium text-(--color-text-primary)">
                          {p.monthlyLimit != null ? `$${p.monthlyLimit}` : '—'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="shrink-0 text-(--color-text-secondary)">适用模型</dt>
                        <dd className="truncate font-medium text-(--color-text-primary)">
                          {p.models || '—'}
                        </dd>
                      </div>
                    </dl>

                    {/* 权益标签：固定高度，只展示前 3 个 */}
                    <div className="mt-2 flex min-h-[3.5rem] flex-wrap content-start gap-1.5">
                      {(p.features ?? []).slice(0, 3).map((feature) => (
                        <span
                          key={feature}
                          className="inline-flex h-[18px] items-center gap-1 rounded-md border border-(--color-border) px-1.5 text-[10px] text-(--color-text-secondary)"
                        >
                          <Check className="size-2.5 text-(--color-accent)" />
                          {feature}
                        </span>
                      ))}
                    </div>

                    {/* 按钮固定在底部 */}
                    <div className="mt-auto pt-2">
                      <span
                        className={`flex h-9 items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-(--color-accent) text-white'
                            : 'border border-(--color-text-primary)/70 text-(--color-text-primary)'
                        }`}
                      >
                        立即充值 →
                      </span>
                      <span className="mt-2 block text-center text-[10px] text-(--color-text-secondary)">
                        {p.footerNote || '支持退款 · 可开发票'}
                      </span>
                    </div>
                  </button>
                )
              })}
      </div>
    </section>
  )
}
