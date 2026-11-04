import React from 'react'

const Progress: React.FC<
  React.PropsWithChildren<{
    percent?: number
    /** 是否在右侧显示百分比标签（大号百分比场景可关掉） */
    showLabel?: boolean
  }>
> = (props) => {
  const { percent = 0, showLabel = true } = props
  const normalizedPercent = Math.min(Math.max(percent ?? 0, 0), 100)

  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-(--color-border)/70">
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,color-mix(in_srgb,var(--color-accent)_55%,transparent),var(--color-accent))] shadow-[0_0_12px_color-mix(in_srgb,var(--color-accent)_35%,transparent)] transition-[width] duration-300 ease-out"
          style={{ width: `${normalizedPercent}%` }}
        />
      </div>
      {showLabel ? (
        <span className="min-w-[3rem] text-right text-[11px] font-medium tabular-nums text-(--color-text-secondary)">
          {normalizedPercent.toFixed(1)}%
        </span>
      ) : null}
    </div>
  )
}

export default Progress
