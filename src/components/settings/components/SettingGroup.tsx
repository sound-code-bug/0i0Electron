/** 设置分组：小标题 + 一张卡片里的一组行 */
export default function SettingGroup({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="mb-8 last:mb-0">
      <div className="settings-section-label mb-2.5 px-1 text-[11px] font-semibold">
        {title}
      </div>
      <div className="settings-group overflow-hidden">
        <div className="flex flex-col divide-y divide-(--color-border)">{children}</div>
      </div>
    </div>
  )
}
