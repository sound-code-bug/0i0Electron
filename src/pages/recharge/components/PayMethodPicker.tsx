import { Check, ShieldCheck } from 'lucide-react'
import { CreditCard, Smartphone, Wallet, type LucideIcon } from 'lucide-react'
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

/** 支付方式选择 */
export default function PayMethodPicker({
  methods,
  selected,
  onSelect,
}: {
  methods: PaymentMethodOption[]
  selected: PayMethodId
  onSelect: (id: PayMethodId) => void
}) {
  return (
    <section className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4 transition-colors">
      <div className="mb-4 flex items-center gap-1.5 text-xs font-medium text-(--color-text-secondary)">
        <ShieldCheck className="size-3.5 text-(--color-accent)" />
        选择支付方式
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {methods.length === 0 && (
          <p className="col-span-full rounded-lg border border-dashed border-(--color-border) px-3 py-4 text-center text-[11.5px] text-(--color-text-secondary)">
            暂未开通在线支付，请联系管理员
          </p>
        )}
        {methods.map(({ id, label }) => {
          const Icon = PAY_METHOD_ICONS[id] ?? CreditCard
          const active = id === selected
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-xs transition-all duration-200 ${
                active
                  ? 'border-(--color-accent) bg-(--color-accent)/5 text-(--color-text-primary)'
                  : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-text-primary)'
              }`}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                  active ? 'bg-(--color-accent)/10 text-(--color-accent)' : 'bg-(--color-sidebar-hover) text-(--color-text-secondary)'
                }`}
              >
                <Icon className="size-4.5" />
              </span>
              <span className="flex-1 text-left font-medium">{label}</span>
              {active && <Check className="size-4 text-(--color-accent)" />}
            </button>
          )
        })}
      </div>
    </section>
  )
}
