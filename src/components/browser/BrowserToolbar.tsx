import type React from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Copy,
  ExternalLink,
  Globe2,
  Home,
  RotateCw,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import type { BrowserControlSnapshot } from '@/services/browser-control'
import type { BrowserViewState } from './browser-types'

interface BrowserToolbarProps {
  state: BrowserViewState
  address: string
  inputRef: React.RefObject<HTMLInputElement | null>
  control: BrowserControlSnapshot
  showPopupButton: boolean
  onAddressChange: (value: string) => void
  onAddressFocus: () => void
  onAddressBlur: () => void
  onAddressKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onStop: () => void
  onHome: () => void
  onCopy: () => void
  onToggleControl: () => void
  onOpenPopup?: () => void
  onClose: () => void
}

function hostOf(url: string): string {
  if (!url || url === 'about:blank') return ''
  try {
    return new URL(url).host
  } catch {
    return url.replace(/^file:\/\/\/?/i, '').slice(0, 60)
  }
}

function controlText(control: BrowserControlSnapshot): string {
  if (control.controller === 'agent') return control.busy ? 'AI 操作中' : 'AI 待命'
  if (control.controller === 'user') return '你已接管'
  return '浏览器待命'
}

function ControlDot({ control }: { control: BrowserControlSnapshot }) {
  const color =
    control.controller === 'agent'
      ? 'bg-sky-400'
      : control.controller === 'user'
        ? 'bg-amber-400'
        : 'bg-zinc-500'
  return <span className={`size-1.5 rounded-full ${color}`} aria-hidden="true" />
}

export default function BrowserToolbar({
  state,
  address,
  inputRef,
  control,
  showPopupButton,
  onAddressChange,
  onAddressFocus,
  onAddressBlur,
  onAddressKeyDown,
  onBack,
  onForward,
  onReload,
  onStop,
  onHome,
  onCopy,
  onToggleControl,
  onOpenPopup,
  onClose,
}: BrowserToolbarProps) {
  const hasUrl = Boolean(state.url && state.url !== 'about:blank')
  const title = state.title || hostOf(state.url) || '新标签页'

  const buttonClass =
    'flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)] disabled:pointer-events-none disabled:opacity-30'

  return (
    <div className="border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button
          type="button"
          disabled={!state.canGoBack}
          title="后退 (Alt+←)"
          aria-label="后退"
          onClick={onBack}
          className={buttonClass}
        >
          <ArrowLeft className="size-4" strokeWidth={1.8} />
        </button>
        <button
          type="button"
          disabled={!state.canGoForward}
          title="前进 (Alt+→)"
          aria-label="前进"
          onClick={onForward}
          className={buttonClass}
        >
          <ArrowRight className="size-4" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          title={state.isLoading ? '停止加载 (Esc)' : '刷新 (Ctrl+R)'}
          aria-label={state.isLoading ? '停止加载' : '刷新'}
          onClick={state.isLoading ? onStop : onReload}
          className={buttonClass}
        >
          {state.isLoading ? (
            <X className="size-4" strokeWidth={2} />
          ) : (
            <RotateCw className="size-4" strokeWidth={1.8} />
          )}
        </button>

        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]">
            {hasUrl ? (
              <Globe2 className="size-3.5" strokeWidth={1.8} />
            ) : (
              <Search className="size-3.5" strokeWidth={1.8} />
            )}
          </span>
          <input
            ref={inputRef}
            value={address}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="输入网址或关键词，回车打开"
            aria-label="浏览器地址栏"
            onChange={(event) => onAddressChange(event.target.value)}
            onFocus={(event) => {
              onAddressFocus()
              event.currentTarget.select()
            }}
            onBlur={onAddressBlur}
            onKeyDown={onAddressKeyDown}
            className="h-7 w-full min-w-0 rounded-md border border-[var(--color-border)] bg-[var(--color-bg-primary)] pl-8 pr-8 text-xs text-[var(--color-text-primary)] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-accent)]"
          />
          {address && (
            <button
              type="button"
              title="清空地址"
              aria-label="清空地址"
              onClick={() => {
                onAddressChange('')
                inputRef.current?.focus()
              }}
              className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)]"
            >
              <X className="size-3" strokeWidth={2} />
            </button>
          )}
        </div>

        <button
          type="button"
          title="复制当前地址"
          aria-label="复制当前地址"
          disabled={!hasUrl}
          onClick={onCopy}
          className={buttonClass}
        >
          <Copy className="size-3.5" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          title="回到起始页"
          aria-label="回到起始页"
          onClick={onHome}
          className={buttonClass}
        >
          <Home className="size-3.5" strokeWidth={1.8} />
        </button>

        {showPopupButton && onOpenPopup && (
          <button
            type="button"
            title="在独立窗口中打开"
            aria-label="在独立窗口中打开"
            onClick={onOpenPopup}
            className={buttonClass}
          >
            <ExternalLink className="size-3.5" strokeWidth={1.8} />
          </button>
        )}

        <button
          type="button"
          title="收起侧边浏览器"
          aria-label="收起侧边浏览器"
          onClick={onClose}
          className={buttonClass}
        >
          <X className="size-4" strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex h-5 items-center gap-2 px-2.5 pb-1 text-[10px] text-[var(--color-text-secondary)]">
        <span className="min-w-0 flex-1 truncate" title={state.title || state.url}>
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-1" title={control.label}>
          <ControlDot control={control} />
          {control.controller === 'agent' ? (
            <Bot className="size-3" strokeWidth={1.8} aria-hidden="true" />
          ) : control.controller === 'user' ? (
            <UserRound className="size-3" strokeWidth={1.8} aria-hidden="true" />
          ) : null}
          <span>{controlText(control)}</span>
        </span>
        <button
          type="button"
          onClick={onToggleControl}
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)]"
          title={control.controller === 'user' ? '把控制权交还 AI' : '由你接管浏览器'}
        >
          {control.controller === 'user' ? '交还 AI' : '接管'}
        </button>
      </div>

      {state.isLoading && (
        <div className="h-0.5 w-full overflow-hidden bg-[var(--color-border)]">
          <div className="h-full w-1/3 animate-[browser-loading_1.2s_ease-in-out_infinite] rounded-full bg-[var(--color-accent)]" />
        </div>
      )}
    </div>
  )
}
