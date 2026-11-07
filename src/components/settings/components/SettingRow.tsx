/** 单行设置项：图标 + 名称 + 说明 + 右侧控件 */
export default function SettingRow({
  icon,
  label,
  desc,
  children,
}: {
  icon?: React.ReactNode
  label: string
  desc?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span className="flex size-4 shrink-0 items-center justify-center text-(--color-text-secondary)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="truncate text-[13px] text-(--color-text-primary)">{label}</div>
          {desc ? (
            <div className="mt-0.5 text-[11.5px] leading-4 text-(--color-text-secondary)">{desc}</div>
          ) : null}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
