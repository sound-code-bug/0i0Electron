/** 设置面板通用容器：标题 + 描述 + 内容 */
export default function SettingsPanel({
  title,
  desc,
  children,
}: {
  icon?: React.ReactNode
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-6">
        <h3 className="text-[17px] font-semibold text-(--color-text-primary)">{title}</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-(--color-text-secondary)">{desc}</p>
      </div>
      {children}
    </div>
  )
}
