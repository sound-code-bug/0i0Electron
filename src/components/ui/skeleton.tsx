import { cn } from "@/lib/utils";

/**
 * 全站统一骨架屏：加载中先占住最终布局，数据回来再换内容，
 * 避免先闪空状态/转圈。颜色走主题变量，明暗自动适配；
 * animate-pulse 幅度小，不刺眼。aria-busy 供读屏识别。
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded bg-(--color-surface-muted)", className)}
    />
  );
}

/** 竖版卡片网格骨架（角色广场 / 我的创作同款列数可调） */
export function CardGridSkeleton({
  count = 10,
  className = "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
  coverClassName = "aspect-[3/4]",
  lines = true,
}: {
  count?: number;
  className?: string;
  coverClassName?: string;
  /** 卡片文字在封面外时显示标题行；文字压图上的卡片关掉 */
  lines?: boolean;
}) {
  return (
    <div className={cn("grid gap-3", className)} aria-busy="true" aria-label="加载中">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} aria-hidden="true">
          <Skeleton className={cn("w-full rounded-2xl", coverClassName)} />
          {lines && (
            <>
              <Skeleton className="mt-3 h-3.5 w-2/3" />
              <Skeleton className="mt-2 h-3 w-full opacity-70" />
              <Skeleton className="mt-1.5 h-3 w-1/2 opacity-50" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** 列表行骨架（消息 / 音色 / 会话）：头像 + 两行文字 */
export function RowListSkeleton({
  count = 5,
  compact = false,
  className,
}: {
  count?: number;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={className} aria-busy="true" aria-label="加载中">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className={cn(
            "flex items-center",
            compact ? "gap-2.5 px-3 py-2.5" : "gap-3.5 px-5 py-4",
          )}
        >
          <Skeleton
            className={cn("shrink-0 rounded-full", compact ? "size-9" : "size-10")}
          />
          <div className="min-w-0 flex-1">
            <Skeleton className={cn("w-1/3", compact ? "h-3" : "h-3.5")} />
            <Skeleton
              className={cn("mt-2 w-3/4 opacity-70", compact ? "h-2.5" : "h-3")}
            />
          </div>
          {!compact && <Skeleton className="h-3 w-10 shrink-0 opacity-50" />}
        </div>
      ))}
    </div>
  );
}
