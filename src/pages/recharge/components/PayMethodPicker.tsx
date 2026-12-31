import { Check, CreditCard, Smartphone, Wallet, type LucideIcon } from 'lucide-react'
import type { PayMethodId } from '../data'

export interface PaymentMethodOption {
  id: PayMethodId
  label: string
}

const PAY_METHOD_ICONS: Record<string, LucideIcon> = {
  wechat: Smartphone,
  alipay: Wallet,
  card: CreditCard,
}

/**
 * 支付方式：结算栏内的紧凑选择器。
 * 原来是一整块独立 Card（标题 + 每项 8px 图标底 + 右侧对勾），
 * 在 320px 宽的侧栏里放不下，所以改成两列小按钮。
 */
export default function PayMethodPicker({
  methods,
  selected,
  onSelect,
}: {
  methods: PaymentMethodOption[]
  selected: PayMethodId
  onSelect: (id: PayMethodId) => void
}) {
  if (methods.length === 0) {
    return (
      <p className="m-0 rounded-lg border border-dashed border-(--color-border) px-3 py-2.5 text-center text-[11px] text-(--color-text-secondary)">
        暂未开通在线支付，请联系管理员
      </p>
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      {methods.map(({ id, label }) => {
        const Icon = PAY_METHOD_ICONS[id] ?? CreditCard
        const active = id === selected

        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-pressed={active}
            className={`flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[12px] transition-colors duration-150 ${
              active
                ? 'border-(--color-accent) bg-[color-mix(in_srgb,var(--color-accent)_6%,transparent)] font-medium text-(--color-text-primary)'
                : 'border-(--color-border)/80 text-(--color-text-secondary) hover:border-(--color-accent)/45 hover:text-(--color-text-primary)'
            }`}
          >
            <Icon
              className={`size-4 shrink-0 ${
                active ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'
              }`}
            />
            <span className="truncate">{label}</span>
            {active && <Check className="ml-auto size-3 shrink-0 text-(--color-accent)" />}
          </button>
        )
      })}
    </div>
  )
}
