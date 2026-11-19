import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react'
import { CheckCircle2, Info, X, XCircle } from 'lucide-react'

type ToastType = 'success' | 'error' | 'info'

interface ToastItem {
  id: string
  message: string
  type: ToastType
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast 必须在 ToastProvider 内使用')
  return ctx
}

const ICON_MAP: Record<ToastType, ReactNode> = {
  success: <CheckCircle2 className="size-4 text-emerald-400" />,
  error: <XCircle className="size-4 text-red-400" />,
  info: <Info className="size-4 text-(--color-accent)" />,
}

const BG_MAP: Record<ToastType, string> = {
  success: 'border-emerald-500/20 bg-emerald-500/8',
  error: 'border-red-500/20 bg-red-500/8',
  info: 'border-(--color-accent)/20 bg-(--color-accent)/8',
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const toast = useCallback((message: string, type: ToastType = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev, { id, message, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3000)
  }, [])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Toast 容器：固定定位。
          w-max 不能省：fixed + left-1/2 且没给 width 时，宽度是 shrink-to-fit，
          可用的只有视口右半边，短提示也会被挤成两行。 */}
      <div className="pointer-events-none fixed left-1/2 top-[6.5rem] z-[9999] flex w-max max-w-[calc(100vw_-_2rem)] -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto flex animate-toast-in items-center gap-2 rounded-xl border px-3.5 py-2 text-sm shadow-lg backdrop-blur transition-all ${BG_MAP[item.type]}`}
          >
            {ICON_MAP[item.type]}
            <span className="max-w-[min(480px,calc(100vw_-_7rem))] break-words text-(--color-text-primary)">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="ml-1 flex size-5 cursor-pointer items-center justify-center rounded text-(--color-text-secondary) hover:text-(--color-text-primary)"
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
