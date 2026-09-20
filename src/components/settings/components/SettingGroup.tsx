/** 设置分组：标题 + 子项 */
export default function SettingGroup({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-(--color-text-secondary)">
        {title}
      </div>
      <div className="flex flex-col divide-y divide-(--color-border) rounded-[10px] border border-(--color-border) bg-(--color-bg-primary)">
        {children}
      </div>
    </div>
  )
}
