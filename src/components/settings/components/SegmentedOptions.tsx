/** 分段选择控件：语言 / 字体大小 / 输出长度等 */
export default function SegmentedOptions<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="flex shrink-0 rounded-lg border border-(--color-border) bg-(--color-bg-primary) p-0.5">
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`cursor-pointer rounded-[7px] px-2.5 py-1 text-[12px] transition-colors ${
              active
                ? 'bg-(--color-sidebar-active-bg) font-medium text-(--color-accent-text) shadow-sm'
                : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
