import { Check, Crown } from 'lucide-react'
import type { VipPlan } from '../data'

/** 会员套餐卡（月包 / 季包 / 年包）：与积分卡统一高度与按钮位置 */
export default function VipPlanCard({
  plan,
  active,
  onClick,
}: {
  plan: VipPlan
  active: boolean
  onClick: () => void
}) {
  const saved =
    plan.originalAmount && plan.originalAmount > plan.price
      ? Number((plan.originalAmount - plan.price).toFixed(2))
      : 0

  return (
    <button
      type="button"
      onClick={onClick}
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

      {/* 角标 */}
      <div className="flex h-5 items-center">
        {plan.tag && (
          <span className="inline-flex rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[10px] font-medium text-(--color-accent)">
            {plan.tag}
          </span>
        )}
      </div>

      {/* 标题：固定两行 */}
      <div className="mt-1 flex min-h-[2.5rem] items-start gap-1.5">
        <Crown
          className={`mt-0.5 size-3.5 shrink-0 ${active ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'}`}
        />
        <span className="line-clamp-2 text-sm font-semibold leading-5 text-(--color-text-primary)">
          {plan.name}
        </span>
      </div>

      {/* 价格区：固定高度 */}
      <div className="mt-1 flex h-14 flex-col justify-end">
        <div className="flex items-baseline gap-1.5">
          <span
            className={`text-2xl font-semibold tracking-tight ${
              active ? 'text-(--color-accent)' : 'text-(--color-text-primary)'
            }`}
          >
            ¥{plan.price}
          </span>
          <span className="text-[11px] text-(--color-text-secondary)">
            / {plan.duration}
          </span>
        </div>
        <div className="h-[15px] text-[11px] text-(--color-text-secondary)">
          {plan.originalAmount && plan.originalAmount > plan.price ? (
            <span className="line-through">¥{plan.originalAmount}</span>
          ) : null}
        </div>
      </div>

      {/* 优惠区：固定两行 */}
      <div className="mt-2 flex min-h-[3.25rem] flex-col justify-center gap-0.5 rounded-lg bg-(--color-accent)/8 px-2.5 py-2 text-[11px] leading-4 text-(--color-accent)">
        <div>{saved > 0 ? `比原价省 ¥${saved}` : `到账 ${plan.points} 积分`}</div>
        <div>{plan.points > 0 ? `到账 ${plan.points} 积分` : '会员权益立即生效'}</div>
      </div>

      {/* 信息行：固定三条 */}
      <dl className="mt-3 space-y-1.5 border-t border-(--color-border) pt-3 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="shrink-0 text-(--color-text-secondary)">备注</dt>
          <dd className="truncate font-medium text-(--color-text-primary)" title={plan.description}>
            {plan.description || '—'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="shrink-0 text-(--color-text-secondary)">月限额</dt>
          <dd className="truncate font-medium text-(--color-text-primary)">
            {plan.monthlyLimit != null ? `$${plan.monthlyLimit}` : '—'}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="shrink-0 text-(--color-text-secondary)">适用模型</dt>
          <dd className="truncate font-medium text-(--color-text-primary)">
            {plan.models || '—'}
          </dd>
        </div>
      </dl>

      {/* 权益标签：固定高度 */}
      <div className="mt-2 flex min-h-[3.5rem] flex-wrap content-start gap-1.5">
        {(plan.features ?? []).slice(0, 3).map((feature) => (
          <span
            key={feature}
            className="inline-flex h-[18px] items-center gap-1 rounded-md border border-(--color-border) px-1.5 text-[10px] text-(--color-text-secondary)"
          >
            <Check className="size-2.5 text-(--color-accent)" />
            {feature}
          </span>
        ))}
      </div>

      {/* 按钮固定底部 */}
      <div className="mt-auto pt-2">
        <span
          className={`flex h-9 items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors ${
            active
              ? 'bg-(--color-accent) text-white'
              : 'border border-(--color-text-primary)/70 text-(--color-text-primary)'
          }`}
        >
          立即开通 →
        </span>
        <span className="mt-2 block text-center text-[10px] text-(--color-text-secondary)">
          {plan.footerNote || '支持退款 · 可开发票'}
        </span>
      </div>
    </button>
  )
}
