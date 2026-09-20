/** 单行设置项：图标 + 名称 + 说明 + 右侧控件 */
export default function SettingRow({
  icon,
  label,
  desc,
  children,
}: {
  icon: React.ReactNode
  label: string
  desc?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
          {icon}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm text-(--color-text-primary)">{label}</div>
          {desc && <div className="mt-0.5 truncate text-[11px] text-(--color-text-secondary)">{desc}</div>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
