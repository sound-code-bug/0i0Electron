import { SETTINGS_MENU, type SettingsKey } from '../data'

/** 侧边导航菜单（桌面固定栏 / 小屏抽屉共用） */
export default function SettingsMenu({
  activeKey,
  onSelect,
}: {
  activeKey: SettingsKey
  onSelect: (key: SettingsKey) => void
}) {
  return (
    <nav className="flex flex-col gap-1 p-3">
      {SETTINGS_MENU.map(({ key, label, icon: Icon }) => {
        const active = key === activeKey
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all duration-200 ${
              active
                ? 'bg-(--color-accent)/10 font-medium text-(--color-accent)'
                : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
            }`}
          >
            <Icon className="size-4 shrink-0" />
            <span className="truncate text-sm">{label}</span>
            {active && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-(--color-accent)" />}
          </button>
        )
      })}
    </nav>
  )
}
