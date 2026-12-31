import { ChevronRight } from 'lucide-react'

/** 可点击跳转行：与 SettingRow 同一行高/字号，右侧值 + 箭头 */
export default function ClickableRow({
  icon,
  label,
  desc,
  value,
  onClick,
}: {
  icon?: React.ReactNode
  label: string
  desc?: string
  value?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="settings-row flex w-full cursor-pointer items-center justify-between gap-6 px-5 py-4 text-left"
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="truncate text-[14px] font-medium leading-5 tracking-[-0.01em] text-(--color-text-primary)">
            {label}
          </div>
          {desc ? (
            <div className="mt-0.5 text-[12.5px] leading-[18px] text-(--color-text-secondary)">
              {desc}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {value ? (
          <span className="text-[12.5px] tabular-nums text-(--color-text-secondary)">{value}</span>
        ) : null}
        <ChevronRight className="size-4 text-(--color-text-muted)" />
      </div>
    </button>
  )
}
