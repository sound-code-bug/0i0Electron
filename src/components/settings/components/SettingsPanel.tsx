/** 设置面板通用容器：图标 + 标题 + 描述 + 内容 */
export default function SettingsPanel({
  icon,
  title,
  desc,
  children,
}: {
  icon: React.ReactNode
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-5 flex items-center gap-2.5">
        <span className="flex size-8.5 shrink-0 items-center justify-center rounded-lg bg-(--color-accent)/10 text-(--color-accent)">
          {icon}
        </span>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-(--color-text-primary)">{title}</h3>
          <p className="mt-0.5 truncate text-[10px] text-(--color-text-secondary)">{desc}</p>
        </div>
      </div>
      {children}
    </div>
  )
}
