import { Check, Crown } from 'lucide-react'
import type { VipPlan } from '../data'

/** 会员套餐卡（月包 / 季包 / 年包） */
export default function VipPlanCard({
  plan,
  active,
  onClick,
}: {
  plan: VipPlan
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex cursor-pointer flex-col rounded-[10px] border p-4 text-left transition-all duration-200 ${
        active
          ? 'border-(--color-accent) bg-(--color-accent)/5 shadow-sm'
          : 'border-(--color-border) hover:border-(--color-accent)/40 hover:bg-(--color-sidebar-hover)'
      }`}
    >
      {plan.tag && (
        <span
          className={`absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
            plan.popular ? 'bg-(--color-accent) text-white' : 'bg-(--color-text-secondary) text-white'
          }`}
        >
          {plan.tag}
        </span>
      )}
      {active && (
        <span className="absolute right-3 top-3 flex size-4 items-center justify-center rounded-full bg-(--color-accent) text-white">
          <Check className="size-2.5" />
        </span>
      )}

      {/* 头部：名称 + 权益积分 */}
      <div className="flex items-center gap-2">
        <Crown className={`size-4 ${active ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'}`} />
        <span className="text-sm font-semibold text-(--color-text-primary)">{plan.name}</span>
        <span className="text-[11px] text-(--color-text-secondary)">{plan.duration}</span>
      </div>

      {/* 价格 */}
      <div className="mt-3 flex items-baseline gap-1">
        <span className={`text-2xl font-semibold tracking-tight ${active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'}`}>
          ¥{plan.price}
        </span>
        <span className="text-[11px] text-(--color-text-secondary)">折合 ¥{plan.monthlyPrice}/月</span>
      </div>
      {plan.save > 0 && (
        <span className="mt-1 text-[11px] font-medium text-(--color-accent)">立省 ¥{plan.save} · 到账 {plan.points} 积分</span>
      )}

      {/* 权益列表 */}
      <ul className="mt-4 flex flex-1 flex-col gap-1.5">
        {plan.perks.map((perk) => (
          <li key={perk} className="flex items-center gap-1.5 text-[11px] text-(--color-text-secondary)">
            <Check className="size-3 shrink-0 text-(--color-accent)" />
            {perk}
          </li>
        ))}
      </ul>
    </button>
  )
}
