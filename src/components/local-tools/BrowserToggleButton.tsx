interface BrowserToggleButtonProps {
  sidebarOpen: boolean
  onToggle: () => void
}

export default function BrowserToggleButton({ sidebarOpen, onToggle }: BrowserToggleButtonProps) {
  if (!window.browserView) return null

  return (
    <button
      type="button"
      onClick={onToggle}
      title={sidebarOpen ? '关闭侧边栏浏览器' : '打开侧边栏浏览器'}
      className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
        sidebarOpen
          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10 text-[var(--color-accent)]'
          : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]'
      }`}
    >
      {sidebarOpen ? '关闭浏览器' : '侧边栏浏览器'}
    </button>
  )
}
