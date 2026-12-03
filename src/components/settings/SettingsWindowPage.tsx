import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Minus, X } from 'lucide-react'
import SettingsSurface from '@/components/settings/SettingsSurface'
import type { SettingsKey } from '@/components/settings/data'
import { ToastProvider } from '@/components/ui/toast'
import { cn } from '@/lib/utils'

const VALID_KEYS: SettingsKey[] = [
  'system', 'account', 'memory', 'data', 'security', 'privacy', 'help', 'about',
]

/**
 * 独立系统设置窗口的页面（由主进程加载 #/settings-window?key=xxx）。
 *
 * 这个窗口不套 MainLayout / AuthGuard / RealtimeProvider：它没有侧边栏、
 * 不参与聊天轮询，是一个纯粹的、可独立拖动/放副屏的设置窗口。
 */
export default function SettingsWindowPage() {
  const location = useLocation()
  const [activeKey, setActiveKey] = useState<SettingsKey>(() => {
    const key = new URLSearchParams(location.search).get('key')
    return (VALID_KEYS.includes(key as SettingsKey) ? key : 'account') as SettingsKey
  })
  const [maximized, setMaximized] = useState(false)

  // 窗口最大化 / 全屏时收平外框留白与圆角（与主窗口同一套变量）。
  useEffect(() => {
    const ipc = window.ipcRenderer
    if (!ipc) return
    const handler = (_event: unknown, next: unknown) => {
      const value = Boolean(next)
      setMaximized(value)
      document.documentElement.classList.toggle('window-maximized', value)
    }
    ipc.on('window:maximized', handler)
    return () => {
      ipc.off('window:maximized', handler)
    }
  }, [])

  // 窗口已存在时，主进程用事件把新面板推过来（例如菜单里再点「数据」）。
  useEffect(() => {
    const handler = (_event: unknown, key: unknown) => {
      if (typeof key === 'string' && VALID_KEYS.includes(key as SettingsKey)) {
        setActiveKey(key as SettingsKey)
      }
    }
    window.ipcRenderer?.on('settings-window:initial-key', handler)
    return () => {
      window.ipcRenderer?.off('settings-window:initial-key', handler)
    }
  }, [])

  const close = () => {
    // BrowserWindow 渲染页的 window.close() 是最直接的关闭路径；
    // 同时调用专用 IPC，覆盖窗口被标记为非脚本创建时的情况。
    window.close()
    if (window.settingsWindow) {
      void window.settingsWindow.close().catch(() => {
        void window.windowActions?.control('close')
      })
      return
    }
    void window.windowActions?.control('close')
  }

  const minimize = () => {
    void window.windowActions?.control('minimize')
  }

  return (
    <ToastProvider>
      {/* 独立窗口复用主程序主题变量，并使用与主窗口一致的四角弧度。 */}
      <div
        className={cn(
          'settings-window app-window flex h-screen w-screen flex-col overflow-hidden rounded-(--app-window-radius) border border-(--app-window-border)',
          maximized && 'app-window-maximized',
        )}
      >
        {/* 自绘顶栏：可拖动区 + 窗口控制按钮。frame:false 必须靠它才能拖窗口。
            标题居中：macOS 红绿灯在左上、Windows 按钮在右上，居中放都不会被压到。 */}
        <div className="settings-titlebar [-webkit-app-region:drag] relative z-30 flex h-10 shrink-0 items-center justify-center">
          <span className="pointer-events-none text-[12px] font-medium text-(--color-text-secondary)">
            设置
          </span>
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 [-webkit-app-region:no-drag]">
            <button
              type="button"
              title="最小化"
              onClick={minimize}
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
            >
              <Minus className="size-3.5" />
            </button>
            <button
              type="button"
              title="关闭"
              onClick={close}
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition hover:bg-red-500 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>

        {/* 主体：与模态弹窗共用同一份 SettingsSurface */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <SettingsSurface initialKey={activeKey} onClose={close} />
        </div>
      </div>
    </ToastProvider>
  )
}
