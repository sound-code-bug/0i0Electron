import { PencilLine } from 'lucide-react'
import { CUSTOM_MAX, CUSTOM_MIN, QUICK_AMOUNTS } from '../data'

/** 自定义充值：金额输入 + 快速档位 + 到账预览 */
export default function CustomRecharge({
  amount,
  onAmountChange,
  num,
  base,
  bonus,
  total,
}: {
  amount: string
  onAmountChange: (value: string) => void
  num: number
  base: number
  bonus: number
  total: number
}) {
  return (
    <section className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4 transition-colors">
      <div className="mb-4 flex items-center gap-1.5 text-xs font-medium text-(--color-text-secondary)">
        <PencilLine className="size-3.5 text-(--color-accent)" />
        输入充值金额，1 元 = 10 积分
      </div>
      <div className="flex flex-col gap-4">
        {/* 金额输入 */}
        <div className="flex items-center rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-4 py-3 transition-colors focus-within:border-(--color-accent)">
          <span className="mr-2 text-2xl font-bold text-(--color-text-secondary)">¥</span>
          <input
            type="number"
            min={CUSTOM_MIN}
            max={CUSTOM_MAX}
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            placeholder={`${CUSTOM_MIN} ~ ${CUSTOM_MAX}`}
            className="w-full bg-transparent text-2xl font-semibold tracking-tight text-(--color-text-primary) outline-none placeholder:text-(--color-text-secondary)/40"
          />
        </div>

        {/* 快速档位 */}
        <div className="flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onAmountChange(String(value))}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs transition-all duration-200 ${
                num === value
                  ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                  : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-text-primary)'
              }`}
            >
              ¥{value}
            </button>
          ))}
        </div>

        {/* 到账预览 */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-(--color-sidebar-hover) px-4 py-3">
          <div>
            <div className="text-[11px] text-(--color-text-secondary)">基础积分</div>
            <div className="mt-0.5 text-lg font-semibold text-(--color-text-primary)">{base.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-(--color-text-secondary)">赠送积分</div>
            <div className={`mt-0.5 text-base font-semibold ${bonus > 0 ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'}`}>
              +{bonus}
            </div>
          </div>
          <div className="h-8 w-px bg-(--color-border)" />
          <div>
            <div className="text-[11px] text-(--color-text-secondary)">实际到账</div>
            <div className="mt-0.5 text-lg font-semibold text-(--color-accent)">{total.toLocaleString()} 积分</div>
          </div>
          {num >= 50 && num < 100 && (
            <span className="rounded-md bg-(--color-accent)/10 px-2 py-1 text-[10px] text-(--color-accent)">满 ¥50 赠 5%</span>
          )}
          {num >= 100 && (
            <span className="rounded-md bg-(--color-accent)/10 px-2 py-1 text-[10px] text-(--color-accent)">满 ¥100 赠 10%</span>
          )}
        </div>
      </div>
    </section>
  )
}
