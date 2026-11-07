import { SETTINGS_MENU_GROUPS, type SettingsKey } from '../data'

/** 侧边导航菜单（桌面固定栏 / 小屏抽屉共用） */
export default function SettingsMenu({
  activeKey,
  onSelect,
}: {
  activeKey: SettingsKey
  onSelect: (key: SettingsKey) => void
}) {
  return (
    <nav className="flex flex-col gap-5 p-3">
      {SETTINGS_MENU_GROUPS.map((group) => (
        <div key={group.label}>
          <div className="px-2.5 pb-1.5 text-[10px] font-medium tracking-[0.08em] text-(--color-text-secondary)/70">
            {group.label}
          </div>
          <div className="flex flex-col gap-0.5">
            {group.items.map(({ key, label, icon: Icon }) => {
              const active = key === activeKey
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelect(key)}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                    active
                      ? 'bg-(--color-accent)/10 font-medium text-(--color-accent)'
                      : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
                  }`}
                >
                  <Icon className="size-4 shrink-0" strokeWidth={1.8} />
                  <span className="truncate">{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )
}
