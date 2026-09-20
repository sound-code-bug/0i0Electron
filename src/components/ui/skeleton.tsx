interface SkeletonProps {
  className?: string
}

/**
 * 基础骨架占位块。
 * - 使用脉冲闪烁动画（animate-pulse）平滑过渡
 * - aria-hidden 屏蔽无意义内容，避免读屏噪音
 */
export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      data-testid="skeleton-block"
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-(--color-border) ${className}`}
    />
  )
}
