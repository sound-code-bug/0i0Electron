import { Dialog } from '@base-ui/react/dialog'
import SettingsSurface from './SettingsSurface'
import type { SettingsKey } from './data'

/**
 * 浏览器预览 / 无 Electron 环境（没有 settingsWindow API）下的设置弹窗回退。
 * 桌面端改为打开独立系统窗口，见 pages/settings-window/index.tsx。
 */
export default function SettingsDialog({
  open,
  onClose,
  initialKey = 'account',
}: {
  open: boolean
  onClose: () => void
  /** 打开时定位到的面板（顶部菜单栏按分类直达） */
  initialKey?: SettingsKey
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="app-dialog-backdrop fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity duration-300 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex h-[min(680px,88vh)] w-[calc(100vw-48px)] max-w-[1040px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[22px] border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_32px_90px_-32px_rgba(0,0,0,0.6)] outline-none transition-all duration-200 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0">
          <SettingsSurface initialKey={initialKey} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
