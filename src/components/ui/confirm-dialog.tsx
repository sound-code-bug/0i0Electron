import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { useEffect } from 'react'

export type ConfirmStatus = 'info' | 'success' | 'warning' | 'error'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description?: string
  status?: ConfirmStatus
  confirmText?: string
  cancelText?: string
  /** 确认按钮是否显示加载态 */
  loading?: boolean
}

/**
 * 确认按钮的配色：底色与前景色成对给出，保证对比度。
 * 琥珀底配白字只有 2.2:1，所以深色系按钮改用深色文字。
 */
const STATUS_BUTTON_CLASS: Record<ConfirmStatus, string> = {
  info: 'bg-(--color-accent-strong) text-(--color-accent-fg) hover:opacity-90',
  success: 'bg-green-600 text-white hover:bg-green-500',
  warning: 'bg-amber-500 text-amber-950 hover:bg-amber-400',
  error: 'bg-red-600 text-white hover:bg-red-500',
}

/** 标题左侧的状态徽标：同一色系浅底 + 深色图标 */
const STATUS_META: Record<
  ConfirmStatus,
  { icon: typeof Info; badge: string }
> = {
  info: {
    icon: Info,
    badge: 'bg-(--color-accent)/10 text-(--color-accent)',
  },
  success: {
    icon: CheckCircle2,
    badge: 'bg-green-500/10 text-green-600 dark:text-green-400',
  },
  warning: {
    icon: AlertTriangle,
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  error: {
    icon: XCircle,
    badge: 'bg-red-500/10 text-red-600 dark:text-red-400',
  },
}

/**
 * 通用确认弹窗，支持 info / success / warning / error 四种状态。
 *
 * 版式：状态徽标 + 标题 / 说明在上，按钮组放在底部工具栏里靠右。
 * 蒙层只负责接收点击，不把页面压暗——桌面端整屏变暗太重，
 * 弹窗靠自身描边和投影从界面上浮出来。
 * 关闭方式：点蒙层、按 Esc、点取消（均视为取消，不触发确认）。
 */
export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  status = 'info',
  confirmText = '确认',
  cancelText = '取消',
  loading = false,
}: ConfirmDialogProps) {
  // Esc 关闭：确认危害性操作时，键盘用户不该只能靠鼠标
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const meta = STATUS_META[status]
  const StatusIcon = meta.icon

  return (
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="animate-page-enter w-full max-w-[400px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_24px_70px_-20px_rgba(0,0,0,0.45)]"
      >
        <div className="flex items-start gap-3 px-5 pb-4 pt-5">
          <span
            className={`mt-px grid size-8 shrink-0 place-items-center rounded-full ${meta.badge}`}
            aria-hidden="true"
          >
            <StatusIcon className="size-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold leading-6 text-(--color-text-primary)">
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-[13px] leading-relaxed text-(--color-text-secondary)">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* 底部工具栏：取消 / 确认 */}
        <div className="flex items-center justify-end gap-2 border-t border-(--color-border) bg-(--color-surface-muted)/40 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            autoFocus
            className="h-8 cursor-pointer rounded-lg px-3 text-xs text-(--color-text-secondary) transition-colors outline-none hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:opacity-50 ${STATUS_BUTTON_CLASS[status]}`}
          >
            {loading ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
