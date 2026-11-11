import type React from 'react'
import { AlertTriangle, Compass, Globe2, RotateCw, Search } from 'lucide-react'
import type { BrowserViewState } from './browser-types'

interface BrowserViewportProps {
  state: BrowserViewState
  onOpen: (url: string) => void
  onRetry: () => void
  children: React.ReactNode
}

/**
 * 标签页内容区：所有标签的 webview 由 children 保持挂载；
 * 这里只负责空白页 / 错误页覆盖层，不重建 webview。
 */
export default function BrowserViewport({
  state,
  onOpen,
  onRetry,
  children,
}: BrowserViewportProps) {
  const hasPage = Boolean(state.url && state.url !== 'about:blank')
  const error = state.error

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--color-bg-primary)]">
      {children}

      {!hasPage && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--color-bg-primary)] px-6">
          <div className="w-full max-w-sm text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] text-[var(--color-accent)]">
              <Globe2 className="size-5" strokeWidth={1.7} />
            </div>
            <h3 className="mt-3 text-[13px] font-medium text-[var(--color-text-primary)]">
              在侧边打开网页
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
              输入网址或关键词。AI 也可以在后台打开页面、读取内容。
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpen('https://www.bing.com')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-[11px] text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-accent)]/50 hover:bg-[var(--color-border)]"
              >
                <Search className="size-3.5" strokeWidth={1.8} />
                Bing
              </button>
              <button
                type="button"
                onClick={() => onOpen('https://www.baidu.com')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1.5 text-[11px] text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-accent)]/50 hover:bg-[var(--color-border)]"
              >
                <Compass className="size-3.5" strokeWidth={1.8} />
                百度
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--color-bg-primary)] px-6">
          <div className="w-full max-w-sm text-center">
            <div className="mx-auto flex size-10 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <AlertTriangle className="size-5" strokeWidth={1.8} />
            </div>
            <h3 className="mt-3 text-[13px] font-medium text-[var(--color-text-primary)]">
              页面没有打开
            </h3>
            <p className="mt-1 break-words text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
              {error}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <RotateCw className="size-3.5" strokeWidth={2} />
              重试
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
