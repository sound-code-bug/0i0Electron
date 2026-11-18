import { Check } from 'lucide-react'
import { durationText, perDayText, roundsText, unitPriceText, type VipPlan } from '../data'

/**
 * 会员套餐卡：与积分卡同一套三层结构（价格 / 数量 / 折算），
 * 只把「畅玩时长」换成「每日成本」——判断年卡值不值，比的是每天多少钱。
 */
export default function VipPlanCard({
  plan,
  active,
  onClick,
  fallbackBadge,
}: {
  plan: VipPlan
  active: boolean
  onClick: () => void
  /** 后台没配角标时的兜底标签（如「最划算」） */
  fallbackBadge?: string
}) {
  const saved =
    plan.originalAmount && plan.originalAmount > plan.price
      ? Number((plan.originalAmount - plan.price).toFixed(2))
      : 0
  const rounds = roundsText(plan.points)
  const duration = durationText(plan.points)
  const perDay = perDayText(plan.price, plan.days)
  const badge = plan.tag ?? fallbackBadge

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative flex cursor-pointer flex-col rounded-xl border p-3.5 text-left transition-colors duration-150 ${
        active
          ? 'border-(--color-accent) bg-(--color-accent)/5'
          : fallbackBadge
            ? 'border-(--color-accent)/30 bg-(--color-bg-secondary) hover:border-(--color-accent)/50'
            : 'border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/45'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pr-5">
        <span className="text-[10.5px] text-(--color-text-secondary)">
          {plan.days > 0 ? `${plan.days} 天有效` : plan.duration}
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

      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="text-[17px] font-semibold leading-none text-(--color-text-primary)">
          {plan.name}
        </span>
        <span className="ml-auto text-[10.5px] text-(--color-text-secondary)">
          {unitPriceText(plan.price, plan.points)}/积分
        </span>
      </div>

      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span
          className={`text-[22px] font-semibold leading-none tabular-nums ${
            active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'
          }`}
        >
          ¥{plan.price}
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

      <div className="mt-3 h-px bg-(--color-border)" />

      <dl className="m-0 mt-2.5 grid grid-cols-3 gap-1.5">
        <div className="min-w-0">
          <dd className="m-0 truncate text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
            {plan.points.toLocaleString()}
          </dd>
          <dt className="mt-0.5 text-[10px] leading-3 text-(--color-text-secondary)">积分</dt>
        </div>
        <div className="min-w-0">
          <dd className="m-0 truncate text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
            {rounds.replace('约 ', '') || '—'}
          </dd>
          <dt className="mt-0.5 text-[10px] leading-3 text-(--color-text-secondary)">对话</dt>
        </div>
        <div className="min-w-0">
          <dd className="m-0 truncate text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
            {perDay || '—'}
          </dd>
          <dt className="mt-0.5 text-[10px] leading-3 text-(--color-text-secondary)">每天成本</dt>
        </div>
      </dl>

      {/* 后台备注（后台「一句话说明」）；没配时退化成「约 N 天畅玩」 */}
      {(plan.description || duration) && (
        <p
          className="m-0 mt-2 truncate text-[10px] leading-4 text-(--color-text-secondary)"
          title={plan.description || `${duration}畅玩`}
        >
          {plan.description || `${duration}畅玩`}
        </p>
      )}
    </button>
  )
}
