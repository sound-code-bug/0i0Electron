import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

export type ConfirmStatus = 'info' | 'success' | 'warning' | 'error'

interface ConfirmDialogProps {
  open: boolean
  /** 标题 */
  title: string
  /** 正文。放一段话、一个列表、一张图都行 */
  children?: ReactNode
  /**
   * 按钮上方的附加内容：勾选框、补充说明、表单字段都塞这里。
   * 需要「勾选后才允许确认」时，把勾选状态提到调用方，用 confirmDisabled 控制。
   */
  footer?: ReactNode
  onClose: () => void
  onConfirm: () => void
  confirmText?: string
  cancelText?: string
  confirmDisabled?: boolean
  /** 确认按钮显示加载态 */
  loading?: boolean
  status?: ConfirmStatus
}

const STATUS_BUTTON_CLASS: Record<ConfirmStatus, string> = {
  info: 'bg-(--color-accent-strong) text-(--color-accent-fg) hover:opacity-90',
  success: 'bg-green-600 text-white hover:bg-green-500',
  warning: 'bg-amber-500 text-amber-950 hover:bg-amber-400',
  error: 'bg-red-600 text-white hover:bg-red-500',
}

const STATUS_ICON: Record<ConfirmStatus, { icon: typeof Info; badge: string }> = {
  info: { icon: Info, badge: 'bg-(--color-accent)/10 text-(--color-accent)' },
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
 * 确认弹窗：标题 + 正文 + 按钮，其余一律走插槽。
 *
 * 版式：状态徽标 + 标题在顶部，children 是正文，footer 是按钮上方的附加区。
 * 关闭方式：点蒙层、按 Esc、点取消，都算取消。
 */
export default function ConfirmDialog({
  open,
  title,
  children,
  footer,
  onClose,
  onConfirm,
  confirmText = '确认',
  cancelText = '取消',
  confirmDisabled = false,
  loading = false,
  status = 'info',
}: ConfirmDialogProps) {
  // 键盘用户不该只能靠鼠标
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const { icon: StatusIcon, badge } = STATUS_ICON[status]

  return (
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="animate-page-enter w-full max-w-[400px] overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_24px_70px_-20px_rgba(0,0,0,0.45)]"
      >
        <div className="flex items-start gap-3 px-5 pb-4 pt-5">
          <span
            className={`mt-px grid size-8 shrink-0 place-items-center rounded-full ${badge}`}
            aria-hidden="true"
          >
            <StatusIcon className="size-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold leading-6 text-(--color-text-primary)">
              {title}
            </h3>
            {children ? (
              <div className="mt-1 text-[13px] leading-relaxed text-(--color-text-secondary)">
                {children}
              </div>
            ) : null}
          </div>
        </div>

        {footer ? <div className="px-5 pb-4">{footer}</div> : null}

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
            disabled={loading || confirmDisabled}
            className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:cursor-not-allowed disabled:opacity-40 ${STATUS_BUTTON_CLASS[status]}`}
          >
            {loading ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
