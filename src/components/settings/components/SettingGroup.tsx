/**
 * 设置分组：小标题 + 一张卡片里的一组行。
 *
 * 组与组的间距由 SettingsPanel 的 flex gap 统一控制，这里不再自己加外边距，
 * 否则最后一组会多出一段空白。
 */
export default function SettingGroup({
  title,
  desc,
  children,
}: {
  title: string
  /** 组级说明，一行就够 */
  desc?: string
  children: React.ReactNode
}) {
  return (
    <section>
      <div className="mb-2 px-1">
        <h3 className="settings-section-label text-[11px] font-semibold">
          {title}
        </h3>
        {desc ? (
          <p className="mt-0.5 text-[11px] leading-relaxed text-(--color-text-muted)">
            {desc}
          </p>
        ) : null}
      </div>
      <div className="settings-group overflow-hidden">
        <div className="flex flex-col divide-y divide-(--color-border)">
          {children}
        </div>
      </div>
    </section>
  )
}
