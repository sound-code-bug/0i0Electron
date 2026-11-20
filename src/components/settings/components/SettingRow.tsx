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
    <div className="settings-row flex items-center justify-between gap-6 px-4 py-4">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent-text)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium tracking-[-0.01em] text-(--color-text-primary)">
            {label}
          </div>
          {desc ? (
            <div className="mt-0.5 text-[11.5px] leading-4 text-(--color-text-secondary)">
              {desc}
            </div>
          ) : null}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
