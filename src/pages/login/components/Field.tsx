import type { ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'

interface FieldProps {
  label?: string
  value: string
  onChange: (v: string) => void
  type?: 'text' | 'password' | 'email' | 'tel'
  placeholder?: string
  autoComplete?: string
  inputMode?: 'text' | 'numeric' | 'email' | 'tel'
  maxLength?: number
  error?: string
  hint?: string
  leftIcon?: ReactNode
  rightSlot?: ReactNode
  onBlur?: () => void
  disabled?: boolean
}

/** 通用输入框：label + 图标 + 错误/提示文案 + 右侧插槽（密码切换 / 获取验证码等） */
export default function Field({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  autoComplete,
  inputMode,
  maxLength,
  error,
  hint,
  leftIcon,
  rightSlot,
  onBlur,
  disabled,
}: FieldProps) {
  return (
    <div className="space-y-2">
      {label && <label className="block text-[13px] font-medium text-(--color-text-primary)">{label}</label>}
      <div className="relative">
        {leftIcon && (
          <span
            className={cn(
              'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-text-secondary)',
              error && 'text-red-400',
            )}
          >
            {leftIcon}
          </span>
        )}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          maxLength={maxLength}
          onBlur={onBlur}
          disabled={disabled}
          aria-invalid={!!error}
          className={cn(
            'h-11 w-full rounded-xl border bg-(--color-bg-primary) pr-3.5 text-sm text-(--color-text-primary) placeholder:text-(--color-text-muted) transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-60',
            leftIcon ? 'pl-10' : 'pl-3.5',
            Boolean(rightSlot) && 'pr-12',
            error
              ? 'border-red-400 focus-visible:border-red-500 focus-visible:ring-3 focus-visible:ring-red-500/15'
              : 'border-(--color-border) hover:border-(--color-text-muted)/60 focus-visible:border-(--color-accent) focus-visible:ring-3 focus-visible:ring-(--color-accent)/15',
          )}
        />
        {rightSlot && <div className="absolute right-2 top-1/2 -translate-y-1/2">{rightSlot}</div>}
      </div>
      {error ? (
        <p className="text-xs text-red-500">{error}</p>
      ) : hint ? (
        <p className="text-xs text-(--color-text-secondary)">{hint}</p>
      ) : null}
    </div>
  )
}

interface PasswordToggleProps {
  visible: boolean
  onToggle: () => void
  disabled?: boolean
}

/** 密码可见性切换按钮 */
export function PasswordToggle({ visible, onToggle, disabled }: PasswordToggleProps) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onToggle}
      disabled={disabled}
      aria-label={visible ? '隐藏密码' : '显示密码'}
      aria-pressed={visible}
      title={visible ? '隐藏密码' : '显示密码'}
      className="rounded-md p-1.5 text-(--color-text-secondary) transition-all hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) active:scale-95 disabled:opacity-50"
    >
      {visible ? (
        <EyeOff className="size-4" strokeWidth={1.8} />
      ) : (
        <Eye className="size-4" strokeWidth={1.8} />
      )}
    </button>
  )
}
