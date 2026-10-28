import { useCallback, useEffect, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Menu, Settings, X } from 'lucide-react'
import SettingsMenu from './components/SettingsMenu'
import SystemPanel from './components/SystemPanel'
import AccountPanel from './components/AccountPanel'
import MemoryPanel from './components/MemoryPanel'
import VoicePanel from './components/VoicePanel'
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
    voice: <VoicePanel {...props} />,
    data: <DataPanel {...props} />,
    security: <SecurityPanel {...props} />,
    privacy: <PrivacyPanel {...props} />,
    help: <HelpPanel {...props} />,
    about: <AboutPanel {...props} />,
  }
}


/** 系统设置弹窗：左侧导航菜单 + 右侧内容区（响应式双栏） */
export default function SettingsDialog({
  open,
  onClose,
  initialKey = 'system',
}: {
  open: boolean
  onClose: () => void
  /** 打开时定位到的面板（顶部菜单栏按分类直达） */
  initialKey?: SettingsKey
}) {
  const { settings, update, reset, syncError } = useSettings()
  const [activeKey, setActiveKey] = useState<SettingsKey>(initialKey)

  // 每次打开时同步到调用方指定的面板
  useEffect(() => {
    if (open) setActiveKey(initialKey)
  }, [open, initialKey])
  /** 小屏（<768px）抽屉菜单展开状态 */
  const [isMobile, setIsMobile] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  // 跟随窗口宽度切换双栏 / 抽屉布局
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

  // 实时生效：字体大小 / 减弱动效 / 强调色 应用到文档根节点
  useEffect(() => {
    const root = document.documentElement
    root.dataset.fontSize = settings.fontSize
    root.classList.toggle('reduce-motion', settings.reduceMotion)
  }, [settings.fontSize, settings.reduceMotion])

  /** 轻提示：通过全局 message 提示（成功 / 失败） */
  const notify = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    if (type === 'error') message.error(text)
    else message.success(text)
  }, [])

  /** 选中菜单项：高亮并切换内容，小屏下收起抽屉 */
  const handleSelect = (key: SettingsKey) => {
    setActiveKey(key)
    if (isMobile) setMenuOpen(false)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity duration-300 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />

        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex w-[92vw] max-w-270 -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border border-(--color-border) bg-(--color-bg-secondary) shadow-xl outline-none transition-all duration-300 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
          {/* 头部 */}
          <div className="flex shrink-0 items-center justify-between border-b border-(--color-border) px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent)">
                <Settings className="size-4.5" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-(--color-text-primary)">系统设置</h2>
                <p className="text-[11px] text-(--color-text-secondary)">配置账户、通用与数据选项，修改实时保存</p>
              </div>
            </div>
            <Dialog.Close className="flex size-8 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          {/* 双栏主体：左侧菜单 / 右侧内容 */}
          <div className="relative flex min-h-0 h-[min(620px,80vh)]">
            {/* 桌面端左侧菜单（固定 240px） */}
            <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-(--color-border) bg-(--color-bg-primary) md:block">
              <SettingsMenu activeKey={activeKey} onSelect={handleSelect} />
            </aside>

            {/* 小屏：打开菜单按钮 */}
            {isMobile && (
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="absolute left-3 top-3 z-10 flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2.5 py-1.5 text-xs text-(--color-text-secondary) shadow-sm transition-colors hover:text-(--color-text-primary)"
              >
                <Menu className="size-3.5" />
                设置菜单
              </button>
            )}

            {/* 小屏：抽屉式侧边菜单 */}
            {isMobile && menuOpen && (
              <div className="fixed inset-0 z-50">
                <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
                <aside className="absolute left-0 top-0 h-full w-60 overflow-y-auto border-r border-(--color-border) bg-(--color-bg-secondary) shadow-xl">
                  <div className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm font-medium text-(--color-text-primary)">设置菜单</span>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <SettingsMenu activeKey={activeKey} onSelect={handleSelect} />
                </aside>
              </div>
            )}

            {/* 右侧内容区：自适应剩余宽度 */}
            <div className="min-w-0 flex-1 overflow-y-auto p-6">
              {syncError && (
                <div className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-700">
                  {syncError}，当前设置已保存在本机。
                </div>
              )}
              {buildPanels({ settings, update, notify, reset, syncError })[activeKey]}
            </div>


          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
