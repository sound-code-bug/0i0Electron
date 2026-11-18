import { Check } from 'lucide-react'
import {
  bonusPercentText,
  durationText,
  roundsText,
  unitPriceText,
  type RechargePlan,
} from '../data'

/**
 * 积分套餐卡片网格。
 *
 * 卡片信息分三层：
 *   1. 价格层 —— 价格、划线原价、每积分单价（判断贵不贵）
 *   2. 数量层 —— 到账积分、赠送比例（判断给得多不多）
 *   3. 折算层 —— 约多少轮对话、约能玩多久（把抽象积分换成真实时长）
 * 三列小指标条是这一版新增的：之前只有「约 N 轮」一行，卡片显得空。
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

  // 单价最低的一档自动打「最划算」，不依赖后台手工配角标：
  // 套餐调价后标签会跟着走，避免出现「标的不是最便宜的」这种自相矛盾。
  const bestValueId = plans.reduce<string>((best, plan) => {
    const total = plan.points + plan.bonus
    if (!total || !plan.amount) return best
    const current = plans.find((item) => item.id === best)
    const currentUnit = current ? current.amount / (current.points + current.bonus) : Infinity
    return plan.amount / total < currentUnit ? plan.id : best
  }, '')

  // 赠送比例最高的一档，给没有角标的套餐补一个「加赠最多」的提示
  const bestBonusId = plans.reduce<string>((best, plan) => {
    if (!plan.bonus || !plan.points) return best
    const current = plans.find((item) => item.id === best)
    const currentRatio = current ? current.bonus / current.points : -1
    return plan.bonus / plan.points > currentRatio ? plan.id : best
  }, '')

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[13px] font-medium text-(--color-text-primary)">
          选择积分套餐
        </h2>
        <span className="text-[11px] text-(--color-text-secondary)">
          一次性到账 · 余额永久有效
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[168px] animate-pulse rounded-xl border border-(--color-border) bg-(--color-bg-secondary)"
            />
          ))
        ) : plans.length === 0 ? (
          <p className="col-span-full rounded-xl border border-dashed border-(--color-border) px-4 py-8 text-center text-xs text-(--color-text-secondary)">
            暂无可用套餐
          </p>
        ) : (
          plans.map((plan) => {
            const total = plan.points + plan.bonus
            const active = plan.id === selected
            const badge = plan.tag ?? (plan.id === bestValueId ? '最划算' : undefined)
            const bonusPercent = bonusPercentText(plan.bonus, plan.points)
            const rounds = roundsText(total)
            const duration = durationText(total)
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
                className={`relative flex cursor-pointer flex-col rounded-xl border p-3.5 text-left transition-colors duration-150 ${active
                    ? 'border-(--color-accent) bg-(--color-accent)/5'
                    : plan.id === bestValueId
                      ? 'border-(--color-accent)/30 bg-(--color-bg-secondary) hover:border-(--color-accent)/50'
                      : 'border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/45'
                  }`}
              >
                {/* 顶部：发放方式 + 角标，选中时角标让位给对勾 */}
                <div className="flex items-center justify-between gap-2 pr-5">
                  <span className="text-[10.5px] text-(--color-text-secondary)">
                    {plan.bonus > 0 ? `${plan.points} + ${plan.bonus} 赠送` : '一次性到账'}
                  </span>
                  {badge && !active && (
                    <span className="rounded-full bg-(--color-accent)/10 px-1.5 py-[1px] text-[10px] font-medium text-(--color-accent)">
                      {badge}
                    </span>
                  )}
                </div>

                {active && (
                  <span className="absolute right-3 top-3 grid size-4 place-items-center rounded-full bg-(--color-accent) text-white">
                    <Check className="size-2.5" strokeWidth={3} />
                  </span>
                )}

                {/* 到账积分：卡片视觉重心 */}
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-[24px] font-semibold leading-none tabular-nums text-(--color-text-primary)">
                    {total.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-(--color-text-secondary)">积分</span>
                  {bonusPercent && (
                    <span
                      className={`ml-auto rounded-full px-1.5 py-[1px] text-[10px] font-medium ${plan.id === bestBonusId
                          ? 'bg-(--color-accent)/10 text-(--color-accent)'
                          : 'bg-(--color-border)/40 text-(--color-text-secondary)'
                        }`}
                    >
                      {bonusPercent} 加赠
                    </span>
                  )}
                </div>

                {/* 价格行：实付 / 划线原价 / 每积分单价 */}
                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span
                    className={`text-[18px] font-semibold tabular-nums ${active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'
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
                  <span className="ml-auto text-[10.5px] text-(--color-text-secondary)">
                    {unitPriceText(plan.amount, total)}/积分
                  </span>
                </div>

                <div className="mt-3 h-px bg-(--color-border)" />

                {/* 折算层：轮数 / 时长，把积分换成用户能感知的量 */}
                <dl className="m-0 mt-2.5 grid grid-cols-2 gap-2">
                  <div className="min-w-0 flex justify-between items-center">
                    <dt className="mt-0.5 text-[10px] leading-3 text-(--color-text-secondary)">
                      对话轮数
                    </dt>
                    <dd className="m-0 truncate text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
                      {rounds || '—'}
                    </dd>
                  </div>
                  {/* <div className="min-w-0">
                    <dd className="m-0 truncate text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
                      {duration || '—'}
                    </dd>
                    <dt className="mt-0.5 text-[10px] leading-3 text-(--color-text-secondary)">
                      畅玩时长
                    </dt>
                  </div> */}
                </dl>

                {/* 后台备注（后台「一句话说明」）：放最后一行，过长截断，悬停看全 */}
                {plan.description && (
                  <p
                    className="m-0 mt-2 truncate text-[10px] leading-4 text-(--color-text-muted)"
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
