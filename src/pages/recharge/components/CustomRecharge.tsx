import { CUSTOM_MAX, CUSTOM_MIN, QUICK_AMOUNTS } from '../data'

/** 自定义充值：金额输入 + 快速档位 + 到账预览（紧凑版，与套餐网格同栏） */
export default function CustomRecharge({
  amount,
  onAmountChange,
  num,
  base,
  bonus,
  total,
  pointsPerYuan = 10,
}: {
  amount: string
  onAmountChange: (value: string) => void
  num: number
  base: number
  bonus: number
  total: number
  pointsPerYuan?: number
}) {
  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between gap-3 px-1">
        <h2 className="m-0 text-[14px] font-semibold text-(--color-text-primary)">
          自定义充值金额
        </h2>
        <span className="text-[11px] text-(--color-text-secondary)">
          1 元 = {pointsPerYuan} 积分
        </span>
      </div>

      <div className="rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary) p-6">
        <div className="flex h-12 items-center gap-2 rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-4 transition-colors focus-within:border-(--color-accent) focus-within:ring-3 focus-within:ring-(--color-accent)/15">
          <span className="text-[15px] font-medium text-(--color-text-secondary)">¥</span>
          <input
            type="number"
            min={CUSTOM_MIN}
            max={CUSTOM_MAX}
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
            placeholder={`${CUSTOM_MIN} ~ ${CUSTOM_MAX}`}
            className="w-full bg-transparent text-[18px] font-semibold tabular-nums tracking-tight text-(--color-text-primary) outline-none placeholder:text-[13px] placeholder:font-normal placeholder:text-(--color-text-muted)"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((value) => {
            const active = num === value
            return (
              <button
                key={value}
                type="button"
                onClick={() => onAmountChange(String(value))}
                className={`h-9 cursor-pointer rounded-lg border px-3.5 text-[11.5px] tabular-nums transition-colors duration-150 ${
                  active
                    ? 'border-(--color-accent) bg-(--color-accent)/5 font-medium text-(--color-accent)'
                    : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/45 hover:text-(--color-text-primary)'
                }`}
              >
                ¥{value}
              </button>
            )
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-baseline gap-x-5 gap-y-2 rounded-xl bg-(--color-surface-muted)/80 px-4 py-3.5 text-[11.5px]">
          <span className="text-(--color-text-secondary)">
            基础 <span className="font-medium tabular-nums text-(--color-text-primary)">{base.toLocaleString()}</span>
          </span>
          <span className="text-(--color-text-secondary)">
            赠送{' '}
            <span
              className={`font-medium tabular-nums ${
                bonus > 0 ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'
              }`}
            >
              +{bonus}
            </span>
          </span>
          <span className="ml-auto text-(--color-text-secondary)">
            实际到账{' '}
            <span className="text-[13px] font-semibold tabular-nums text-(--color-accent)">
              {total.toLocaleString()}
            </span>{' '}
            积分
          </span>
        </div>
      </div>
    </section>
  )
}
