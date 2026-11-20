/** 设置面板通用容器：标题 + 描述 + 内容。
 * 标题区只保留文字，不再渲染前置图标容器（与参考图一致）。 */
export default function SettingsPanel({
  title,
  desc,
  children,
}: {
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-8">
        <h3 className="text-[22px] font-semibold tracking-[-0.03em] text-(--color-text-primary)">
          {title}
        </h3>
        <p className="mt-2 text-[12px] leading-relaxed text-(--color-text-secondary)">{desc}</p>
      </div>
      {children}
    </div>
  )
}
