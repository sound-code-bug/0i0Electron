import { Globe2, Loader2, Plus, X } from 'lucide-react'
import type { BrowserTabModel } from './browser-types'

interface BrowserTabsProps {
  tabs: BrowserTabModel[]
  activeId: string
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
}

function tabTitle(tab: BrowserTabModel): string {
  if (tab.title) return tab.title
  if (!tab.url || tab.url === 'about:blank') return '新标签页'
  try {
    const parsed = new URL(tab.url)
    return (
      parsed.host ||
      parsed.pathname.split('/').filter(Boolean).pop() ||
      '本地文件'
    )
  } catch {
    return tab.url
  }
}

/**
 * 标签栏。所有标签的 webview 都保持挂载，切换只切显示，
 * 因此每个标签保留自己的历史栈和页面状态。
 */
export default function BrowserTabs({
  tabs,
  activeId,
  onSelect,
  onClose,
  onNew,
}: BrowserTabsProps) {
  return (
    <div
      className="flex h-9 shrink-0 items-end gap-1 overflow-x-auto border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-1.5 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onDoubleClick={(event) => {
        if (event.target === event.currentTarget) onNew()
      }}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            tabIndex={0}
            title={tab.url || tabTitle(tab)}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelect(tab.id)
              }
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault()
                onClose(tab.id)
              }
            }}
            className={`group flex h-8 w-[154px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 px-2 text-[11px] transition-colors ${
              isActive
                ? 'border-[var(--color-border)] bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]'
                : 'border-transparent bg-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {tab.isLoading ? (
              <Loader2
                className="size-3.5 shrink-0 animate-spin text-[var(--color-accent)]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Globe2
                className="size-3.5 shrink-0 text-[var(--color-text-secondary)]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 flex-1 truncate">{tabTitle(tab)}</span>
            <button
              type="button"
              title="关闭标签页"
              aria-label="关闭标签页"
              onClick={(event) => {
                event.stopPropagation()
                onClose(tab.id)
              }}
              className={`flex size-4 shrink-0 items-center justify-center rounded text-[var(--color-text-secondary)] transition-opacity hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)] ${
                isActive
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
              }`}
            >
              <X className="size-3" strokeWidth={2} />
            </button>
          </div>
        )
      })}

      <button
        type="button"
        title="新建标签页 (Ctrl+T)"
        aria-label="新建标签页"
        onClick={onNew}
        className="mb-0.5 flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-border)] hover:text-[var(--color-text-primary)]"
      >
        <Plus className="size-4" strokeWidth={1.8} />
      </button>
    </div>
  )
}
