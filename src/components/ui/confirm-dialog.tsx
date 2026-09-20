import { AlertTriangle, CheckCircle, Info, X, type LucideIcon } from 'lucide-react'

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

const STATUS_CONFIG: Record<
  ConfirmStatus,
  { icon: LucideIcon; ringColor: string; bgColor: string; textColor: string; btnClass: string }
> = {
  info: {
    icon: Info,
    ringColor: 'ring-(--color-accent)/30',
    bgColor: 'bg-(--color-accent)/10',
    textColor: 'text-(--color-accent)',
    btnClass: 'bg-(--color-accent) hover:bg-(--color-accent-hover)',
  },
  success: {
    icon: CheckCircle,
    ringColor: 'ring-green-500/30',
    bgColor: 'bg-green-500/10',
    textColor: 'text-green-500',
    btnClass: 'bg-green-500 hover:bg-green-600',
  },
  warning: {
    icon: AlertTriangle,
    ringColor: 'ring-amber-500/30',
    bgColor: 'bg-amber-500/10',
    textColor: 'text-amber-500',
    btnClass: 'bg-amber-500 hover:bg-amber-600',
  },
  error: {
    icon: X,
    ringColor: 'ring-red-500/30',
    bgColor: 'bg-red-500/10',
    textColor: 'text-red-500',
    btnClass: 'bg-red-500 hover:bg-red-600',
  },
}

/**
 * 通用确认弹窗，支持 info / success / warning / error 四种状态。
 * 带动画入场，点击蒙层关闭（仅取消，不确认）。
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
  if (!open) return null

  const config = STATUS_CONFIG[status]
  const Icon = config.icon

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-page-enter mx-4 w-full max-w-sm rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6 shadow-xl"
      >
        {/* 图标 + 标题 */}
        <div className="flex flex-col items-center gap-3">
          <span
            className={`flex size-12 items-center justify-center rounded-full ${config.bgColor} ${config.textColor} ring-2 ${config.ringColor}`}
          >
            <Icon className="size-6" />
          </span>
          <div className="text-center">
            <h3 className="text-base font-semibold text-(--color-text-primary)">{title}</h3>
            {description && (
              <p className="mt-1.5 text-xs leading-relaxed text-(--color-text-secondary)">
                {description}
              </p>
            )}
          </div>
        </div>

        {/* 按钮 */}
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 cursor-pointer rounded-lg border border-(--color-border) px-4 py-2 text-sm text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50 ${config.btnClass}`}
          >
            {loading ? '处理中…' : confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
