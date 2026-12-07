import { Search } from 'lucide-react'

import { SETTINGS_MENU, type SettingsKey } from '../data'

/**
 * 侧边导航：5 项平铺，不再分组。
 *
 * 合并后每屏的条目数接近，一层分组标题反而多占一行、还要人先读标题再读项。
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
  const items = SETTINGS_MENU.filter((item) => item.label.toLowerCase().includes(query))

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 px-5 py-12 text-center">
        <Search className="size-4 text-(--color-text-muted)" aria-hidden="true" />
        <p className="text-[12px] text-(--color-text-muted)">没有匹配的设置项</p>
      </div>
    )
  }

  return (
    <nav className="flex flex-col gap-0.5 px-2">
      {items.map(({ key, label, icon: Icon }) => {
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
    </nav>
  )
}
