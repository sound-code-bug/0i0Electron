/**
 * 单行设置项（图二/图三语言）：左标题 + 一行说明，右控件；
 * 图标只作小号弱化标记，不再套瓷砖底。全页共用行高与字号（标题 14 / 说明 12.5）。
 */
export default function SettingRow({
  icon,
  label,
  desc,
  children,
}: {
  icon?: React.ReactNode
  label: string
  desc?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="settings-row flex items-center justify-between gap-6 px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center text-(--color-text-secondary)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="text-[14px] font-medium leading-5 tracking-[-0.01em] text-(--color-text-primary)">
            {label}
          </div>
          {desc ? (
            <div className="mt-0.5 max-w-[54ch] text-[12.5px] leading-[18px] text-(--color-text-secondary)">
              {desc}
            </div>
          ) : null}
        </div>
      </div>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  )
}
