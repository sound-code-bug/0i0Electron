import { Check } from 'lucide-react'
import { bonusPercentText, type RechargePlan } from '../data'

/**
 * 积分套餐卡片网格。
 *
 * 布局：按容器宽度自适应列数（auto-fit minmax），不再依赖 xl 视口断点——
 * 窗口拉窄时卡片不会被侧栏 / 旧结算栏挤成 215px 的窄条。
 *
 * 信息层级参考主流积分充值页：到账积分是主视觉，价格次级，
 * 赠送与角标用胶囊收在数字旁；推荐档与选中态都用品牌绿描边强化。
 */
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
  const sharedFeatures = Array.from(
    new Set(plans.flatMap((plan) => plan.features ?? [])),
  ).slice(0, 4)

  // 单价最低的一档自动打「最划算」，不依赖后台手工配角标
  const bestValueId = plans.reduce<string>((best, plan) => {
    const total = plan.points + plan.bonus
    if (!total || !plan.amount) return best
    const current = plans.find((item) => item.id === best)
    const currentUnit = current ? current.amount / (current.points + current.bonus) : Infinity
    return plan.amount / total < currentUnit ? plan.id : best
  }, '')

  // 赠送比例最高的一档，补一个「加赠最多」的提示
  const bestBonusId = plans.reduce<string>((best, plan) => {
    if (!plan.bonus || !plan.points) return best
    const current = plans.find((item) => item.id === best)
    const currentRatio = current ? current.bonus / current.points : -1
    return plan.bonus / plan.points > currentRatio ? plan.id : best
  }, '')

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[14px] font-semibold text-(--color-text-primary)">
          选择积分套餐
        </h2>
        <span className="text-[11px] text-(--color-text-secondary)">
          一次性到账 · 余额永久有效
        </span>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(238px,1fr))] gap-3">
        {loading ? (
          Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[176px] animate-pulse rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)"
            />
          ))
        ) : plans.length === 0 ? (
          <p className="col-span-full rounded-2xl border border-dashed border-(--color-border) px-4 py-8 text-center text-xs text-(--color-text-secondary)">
            暂无可用套餐
          </p>
        ) : (
          plans.map((plan) => {
            const total = plan.points + plan.bonus
            const active = plan.id === selected
            const badge = plan.tag ?? (plan.id === bestValueId ? '最划算' : undefined)
            const recommended = plan.id === bestValueId || !!plan.tag
            const bonusPercent = bonusPercentText(plan.bonus, plan.points)
            const saved =
              plan.originalAmount && plan.originalAmount > plan.amount
                ? Number((plan.originalAmount - plan.amount).toFixed(2))
                : 0

            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => onSelect(plan.id)}
                aria-pressed={active}
                className={`relative flex min-h-[176px] cursor-pointer flex-col rounded-2xl border p-4 text-left transition-all duration-150 ${
                  active
                    ? 'border-(--color-accent) bg-[color-mix(in_srgb,var(--color-accent)_8%,var(--color-bg-secondary))] shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_14%,transparent)]'
                    : recommended
                      ? 'border-(--color-accent)/45 bg-(--color-bg-secondary) shadow-[0_8px_24px_-16px_color-mix(in_srgb,var(--color-accent)_55%,transparent)] hover:border-(--color-accent)'
                      : 'border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/50'
                }`}
              >
                {/* 顶部：发放方式 + 角标（选中时角标让位给对勾） */}
                <div className="flex items-center justify-between gap-2 pr-5">
                  <span className="text-[10.5px] text-(--color-text-secondary)">
                    {plan.bonus > 0 ? `${plan.points} + ${plan.bonus} 赠送` : '一次性到账'}
                  </span>
                  {badge && !active && (
                    <span className="shrink-0 rounded-full bg-(--color-accent) px-1.5 py-[2px] text-[10px] font-medium text-white">
                      {badge}
                    </span>
                  )}
                </div>

                {active && (
                  <span className="absolute right-3 top-3 grid size-[18px] place-items-center rounded-full bg-(--color-accent) text-white">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}

                {/* 到账积分：卡片主视觉 */}
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-[28px] font-semibold leading-none tabular-nums tracking-tight text-(--color-text-primary)">
                    {total.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-(--color-text-secondary)">积分</span>
                </div>
                {bonusPercent && (
                  <span
                    className={`mt-1.5 w-fit rounded-full px-1.5 py-[1px] text-[10px] font-medium ${
                      plan.id === bestBonusId
                        ? 'bg-(--color-accent)/10 text-(--color-accent)'
                        : 'bg-(--color-border)/50 text-(--color-text-secondary)'
                    }`}
                  >
                    {bonusPercent} 加赠
                  </span>
                )}

                <div className="mt-3 h-px bg-(--color-border)" />

                {/* 价格行：实付次级、划线原价与省多少 */}
                <div className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                  <span
                    className={`text-[17px] font-semibold tabular-nums ${
                      active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'
                    }`}
                  >
                    ¥{plan.amount}
                  </span>
                  {saved > 0 && (
                    <>
                      <span className="text-[10.5px] text-(--color-text-secondary) line-through">
                        ¥{plan.originalAmount}
                      </span>
                      <span className="rounded bg-(--color-accent)/10 px-1 py-[1px] text-[10px] font-medium text-(--color-accent)">
                        省 ¥{saved}
                      </span>
                    </>
                  )}
                </div>

                {/* 后台一句话说明：固定末行，过长截断 */}
                {plan.description && (
                  <p
                    className="m-0 mt-auto truncate pt-1.5 text-[10px] leading-4 text-(--color-text-secondary)"
                    title={plan.description}
                  >
                    {plan.description}
                  </p>
                )}
              </button>
            )
          })
        )}
      </div>

      {!loading && sharedFeatures.length > 0 && (
        <p className="mt-3 text-[10.5px] leading-4 text-(--color-text-secondary)">
          全部套餐均含：{sharedFeatures.join(' · ')}
        </p>
      )}
    </section>
  )
}
