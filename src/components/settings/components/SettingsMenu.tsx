import { SETTINGS_MENU, type SettingsKey } from '../data'

/** 侧边导航菜单（桌面固定栏 / 小屏抽屉共用）；平铺展示，search 非空时按名称过滤 */
export default function SettingsMenu({
  activeKey,
  onSelect,
  search = '',
}: {
  activeKey: SettingsKey
  onSelect: (key: SettingsKey) => void
  search?: string
}) {
  const query = search.trim().toLowerCase()
  const items = SETTINGS_MENU.filter((item) => item.label.toLowerCase().includes(query))

  if (items.length === 0) {
    return (
      <div className="px-5 py-10 text-center text-[12px] text-(--color-text-muted)">
        未找到相关设置
      </div>
    )
  }

  return (
    <nav className="flex flex-col gap-0.5 px-2.5">
      {items.map(({ key, label, icon: Icon }) => {
        const active = key === activeKey
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            className={`settings-nav-item flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] ${
              active ? 'is-active font-medium' : ''
            }`}
          >
            <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
            <span className="truncate">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
