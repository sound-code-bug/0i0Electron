/** 设置分组：小标题 + 一张卡片里的一组行 */
export default function SettingGroup({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-2 px-0.5 text-[12px] font-medium text-(--color-text-primary)">{title}</div>
      <div className="overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-primary)/40">
        <div className="flex flex-col divide-y divide-(--color-border)">{children}</div>
      </div>
    </div>
  )
}
