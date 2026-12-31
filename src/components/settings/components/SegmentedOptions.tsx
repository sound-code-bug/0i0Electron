/** 分段选择控件：灰胶囊轨道 + 选中浮起片（浅色白片/深色亮灰片），可带图标，全页统一 */
export default function SegmentedOptions<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T
  options: readonly { value: T; label: string; icon?: React.ReactNode }[]
  onChange: (value: T) => void
}) {
  return (
    <div
      className="flex shrink-0 rounded-full bg-(--settings-muted-surface) p-[3px]"
      role="radiogroup"
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] leading-4 transition-colors ${
              active
                ? 'bg-(--settings-segmented-active) font-medium text-(--color-text-primary) shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
            }`}
          >
            {opt.icon}
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
