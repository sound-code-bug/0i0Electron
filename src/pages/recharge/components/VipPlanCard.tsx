import { Check } from 'lucide-react'
import type { VipPlan } from '../data'

/**
 * 会员套餐卡：只讲三件事——多长有效、多少钱、到账多少积分。
 * 不展示「每天成本」「约 N 天畅玩」「约 N 轮」这类折算值：
 * 折算依赖用量假设，容易被当成承诺。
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
  const badge = plan.tag ?? fallbackBadge

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative flex cursor-pointer flex-col rounded-2xl border p-5 text-left transition-all duration-150 ${
        active
          ? 'border-(--color-accent) bg-[color-mix(in_srgb,var(--color-accent)_8%,var(--color-bg-secondary))] shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_14%,transparent)]'
          : fallbackBadge
            ? 'border-(--color-border) bg-(--color-bg-secondary) hover:border-(--color-accent)/60'
            : 'border-(--color-border)/70 bg-(--color-bg-secondary) hover:border-(--color-accent)/50'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pr-5">
        <span className="text-[10.5px] text-(--color-text-secondary)">
          {plan.days > 0 ? `${plan.days} 天有效` : plan.duration}
        </span>
        {badge && !active && (
          <span className="shrink-0 rounded-md bg-(--color-accent-strong) px-1.5 py-[2px] text-[10px] font-medium text-(--color-accent-fg)">
            {badge}
          </span>
        )}
      </div>

      {active && (
        <span className="absolute right-3 top-3 grid size-4 place-items-center rounded-full bg-(--color-accent-strong) text-(--color-accent-fg)">
          <Check className="size-2.5" strokeWidth={3} />
        </span>
      )}

      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="text-[17px] font-semibold leading-none text-(--color-text-primary)">
          {plan.name}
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

      <div className="mt-4 h-px bg-(--color-border)/70" />

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <span className="text-[10px] leading-3 text-(--color-text-secondary)">到账积分</span>
        <span className="text-[11.5px] font-medium leading-4 tabular-nums text-(--color-text-primary)">
          {plan.points.toLocaleString()}
        </span>
      </div>

      {/* 后台备注（后台「一句话说明」）；没配就不占行 */}
      {plan.description && (
        <p
          className="m-0 mt-2 truncate text-[10px] leading-4 text-(--color-text-secondary)"
          title={plan.description}
        >
          {plan.description}
        </p>
      )}
    </button>
  )
}
