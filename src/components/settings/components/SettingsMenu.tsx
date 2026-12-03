import { Search } from 'lucide-react'

import { SETTINGS_MENU_GROUPS, type SettingsKey } from '../data'

/**
 * 侧边导航：分组 + 图标 + 标签。
 *
 * 分组标题只在有匹配项时出现，搜不到的分组整个隐藏，
 * 避免搜索时留下一堆空标题。
 */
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
  const groups = SETTINGS_MENU_GROUPS.map((group) => ({
    label: group.label,
    items: group.items.filter((item) =>
      item.label.toLowerCase().includes(query),
    ),
  })).filter((group) => group.items.length > 0)

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 px-5 py-12 text-center">
        <Search className="size-4 text-(--color-text-muted)" aria-hidden="true" />
        <p className="text-[12px] text-(--color-text-muted)">没有匹配的设置项</p>
      </div>
    )
  }

  return (
    <nav className="flex flex-col gap-5 px-2">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="settings-section-label px-2 pb-1.5 text-[11px] font-semibold">
            {group.label}
          </div>
          <div className="flex flex-col gap-0.5">
            {group.items.map(({ key, label, icon: Icon }) => {
              const active = key === activeKey
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelect(key)}
                  className={`settings-nav-item flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] ${
                    active ? 'is-active font-medium' : ''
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
