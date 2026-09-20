import SettingsPanel from './SettingsPanel'

/** 未实现设置项的占位容器：说明该区域用途，供后续填充 */
export default function PlaceholderPanel({
  icon,
  title,
  desc,
  note,
}: {
  icon: React.ReactNode
  title: string
  desc: string
  note: string
}) {
  return (
    <SettingsPanel icon={icon} title={title} desc={desc}>
      <div className="flex min-h-52 flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-(--color-border) bg-(--color-bg-primary) p-6 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-(--color-sidebar-hover) text-(--color-text-secondary)">
          {icon}
        </span>
        <p className="text-sm text-(--color-text-primary)">{note}</p>
        <p className="text-xs text-(--color-text-secondary)">该设置项内容区域已预留，后续在此渲染具体配置</p>
      </div>
    </SettingsPanel>
  )
}
