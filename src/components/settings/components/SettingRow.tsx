/** 单行设置项：名称 + 说明在左，控件在右。悬停整行高亮，和卡片分组配合。 */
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
    <div className="settings-row flex items-center justify-between gap-6 px-4 py-3.5">
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <span className="mt-px flex size-7 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent-text)">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="text-[13px] font-medium leading-5 tracking-[-0.01em] text-(--color-text-primary)">
            {label}
          </div>
          {desc ? (
            <div className="mt-0.5 max-w-[52ch] text-[11.5px] leading-4 text-(--color-text-secondary)">
              {desc}
            </div>
          ) : null}
        </div>
      </div>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  )
}
