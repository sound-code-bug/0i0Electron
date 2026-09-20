import { ChevronRight } from 'lucide-react'

/** 可点击跳转行：图标 + 名称 + 说明 + 右侧值/箭头（配合 SettingGroup 使用） */
export default function ClickableRow({
  icon,
  label,
  desc,
  value,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  desc?: string
  value?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-(--color-sidebar-hover)"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm text-(--color-text-primary)">{label}</div>
          {desc && <div className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">{desc}</div>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {value && <span className="text-xs text-(--color-text-secondary)">{value}</span>}
        <ChevronRight className="size-4 text-(--color-text-secondary)" />
      </div>
    </button>
  )
}
