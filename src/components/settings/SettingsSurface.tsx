import { useCallback, useEffect, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Menu, Search, SlidersHorizontal, X } from 'lucide-react'
import SettingsMenu from './components/SettingsMenu'
import SystemPanel from './components/SystemPanel'
import AccountPanel from './components/AccountPanel'
import MemoryPanel from './components/MemoryPanel'
import DataPanel from './components/DataPanel'
import SecurityPanel from './components/SecurityPanel'
import PrivacyPanel from './components/PrivacyPanel'
import HelpPanel from './components/HelpPanel'
import AboutPanel from './components/AboutPanel'
import { useSettings, type SettingsPanelProps } from './useSettings'
import type { SettingsKey } from './data'
import { message } from '@/components/ui/message'

/** 各设置项内容映射：切换菜单时右侧渲染对应面板 */
function buildPanels(props: SettingsPanelProps): Record<SettingsKey, React.ReactNode> {
  return {
    system: <SystemPanel {...props} />,
    account: <AccountPanel {...props} />,
    memory: <MemoryPanel {...props} />,
    data: <DataPanel {...props} />,
    security: <SecurityPanel {...props} />,
    privacy: <PrivacyPanel {...props} />,
    help: <HelpPanel {...props} />,
    about: <AboutPanel {...props} />,
  }
}

/**
 * 设置界面的主体（左侧导航 + 右侧内容），不含外层容器。
 * 主窗口的模态弹窗与独立设置窗口共用这一份，避免两套 UI 漂移。
 *
 * - 弹窗模式：不传 onClose，右上角渲染 Dialog.Close。
 * - 独立窗口模式：传 onClose，右上角渲染普通按钮（关闭当前窗口）。
 */
export default function SettingsSurface({
  initialKey = 'account',
  onClose,
}: {
  initialKey?: SettingsKey
  onClose?: () => void
}) {
  const { settings, update, reset, syncError } = useSettings()
  const [activeKey, setActiveKey] = useState<SettingsKey>(initialKey)
  const [search, setSearch] = useState('')

  // 打开时/外部指定变化（例如菜单从「数据」进入）时同步面板
  useEffect(() => {
    setActiveKey(initialKey)
  }, [initialKey])

  /** 小屏（<768px）抽屉菜单展开状态 */
  const [isMobile, setIsMobile] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const updateLayout = () => {
      setIsMobile(mq.matches)
      if (!mq.matches) setMenuOpen(false)
    }
    updateLayout()
    mq.addEventListener('change', updateLayout)
    return () => mq.removeEventListener('change', updateLayout)
  }, [])

  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    if (type === 'error') message.error(text)
    else message.success(text)
  }, [])

  const handleSelect = (key: SettingsKey) => {
    setActiveKey(key)
    if (isMobile) setMenuOpen(false)
  }

  const renderSearchBox = () => (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-muted)" />
      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="搜索设置"
        className="settings-search-input h-9 w-full rounded-xl pl-8 pr-3 text-[12px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted)"
      />
    </div>
  )

  return (
    <div className="settings-shell flex min-h-0 w-full overflow-hidden">
      {/* 左侧栏 */}
      <aside className="hidden w-[236px] shrink-0 flex-col md:flex">
        <div className="flex shrink-0 items-center gap-2.5 px-5 pb-4 pt-6">
          {/* <span className="settings-title-mark">
            <SlidersHorizontal className="size-3.5" strokeWidth={2} />
          </span> */}
          <div className="min-w-0">
            <div className="text-[14px] font-semibold tracking-tight text-(--color-text-primary)">
              偏好设置
            </div>
            <div className="mt-0.5 truncate text-[10.5px] text-(--color-text-muted)">
              让 0i0 更贴合你的习惯
            </div>
          </div>
        </div>
        <div className="shrink-0 px-3 pb-3">{renderSearchBox()}</div>
        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-4">
          <SettingsMenu activeKey={activeKey} onSelect={handleSelect} search={search} />
        </div>
      </aside>

      {/* 小屏：打开菜单按钮 */}
      {isMobile && (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="absolute left-4 top-4 z-20 flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-(--color-text-secondary) ring-1 ring-(--color-border) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <Menu className="size-3.5" />
          设置菜单
        </button>
      )}

      {/* 小屏：抽屉式侧边菜单 */}
      {isMobile && menuOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <aside className="settings-shell absolute left-0 top-0 flex h-full w-[260px] flex-col overflow-hidden shadow-2xl">
            <div className="flex shrink-0 items-center justify-between px-4 pb-3 pt-4">
              <span className="flex items-center gap-2 text-sm font-medium text-(--color-text-primary)">
                <span className="settings-title-mark">
                  <SlidersHorizontal className="size-3.5" strokeWidth={2} />
                </span>
                偏好设置
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="shrink-0 px-3 pb-1">{renderSearchBox()}</div>
            <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto pb-4">
              <SettingsMenu activeKey={activeKey} onSelect={handleSelect} search={search} />
            </div>
          </aside>
        </div>
      )}

      {/* 右侧内容区 */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* 关闭按钮：弹窗走 Dialog.Close，独立窗口走外部传入的 onClose */}
        {/* {onClose ? (
          <button
            type="button"
            onClick={onClose}
            title="关闭"
            className="absolute right-4 top-4 z-20 flex size-8 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <X className="size-4" />
          </button>
        ) : (
          <Dialog.Close className="absolute right-4 top-4 z-20 flex size-8 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)">
            <X className="size-4" />
          </Dialog.Close>
        )} */}

        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[800px] px-9 pb-14 pt-9 max-md:px-6 max-md:pt-16">
            {syncError && (
              <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
                {syncError}，当前设置已保存在本机。
              </div>
            )}
            {buildPanels({ settings, update, notify, reset, syncError })[activeKey]}
          </div>
        </div>
      </div>
    </div>
  )
}
