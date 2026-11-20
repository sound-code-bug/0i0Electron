import { ChevronRight } from 'lucide-react'

/** 可点击跳转行：图标 + 名称 + 说明 + 右侧值/箭头（配合 SettingGroup 使用） */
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
      className="flex w-full cursor-pointer items-center justify-between gap-6 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-(--color-bg-secondary) text-(--color-text-secondary) ring-1 ring-(--color-border)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium text-(--color-text-primary)">
            {label}
          </div>
          {desc ? (
            <div className="mt-0.5 text-[11.5px] leading-4 text-(--color-text-secondary)">
              {desc}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {value ? (
          <span className="text-[11.5px] tabular-nums text-(--color-text-secondary)">{value}</span>
        ) : null}
        <ChevronRight className="size-3.5 text-(--color-text-secondary)/70" />
      </div>
    </button>
  )
}
