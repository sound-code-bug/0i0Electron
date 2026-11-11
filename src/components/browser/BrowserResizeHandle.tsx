import type React from 'react'

interface BrowserResizeHandleProps {
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onReset: () => void
}

/**
 * 侧边浏览器左边缘的缩放把手。
 * webview 是独立 guest 进程，拖拽期间由 shell 负责临时禁用 pointer-events。
 */
export default function BrowserResizeHandle({
  onPointerDown,
  onReset,
}: BrowserResizeHandleProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="调整侧边浏览器宽度"
      title="拖动调整宽度，双击复位"
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
      className="group absolute left-0 top-0 z-20 flex h-full w-1.5 cursor-col-resize items-center justify-center transition-colors hover:bg-[var(--color-accent)]/30 active:bg-[var(--color-accent)]/50"
    >
      <span className="h-8 w-0.5 rounded-full bg-transparent transition-colors group-hover:bg-[var(--color-accent)]/70" />
    </div>
  )
}
