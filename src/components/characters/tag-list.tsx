import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type TagItem =
  | string
  | {
      label: ReactNode;
      icon?: LucideIcon;
      className?: string;
    };

interface TagListProps {
  items: Array<TagItem | null | undefined | false>;
  className?: string;
  limit?: number;
}

export function TagList({
  items,
  className,
  limit,
}: TagListProps) {
  const normalized = items.filter(Boolean) as TagItem[];
  const visible = typeof limit === "number" ? normalized.slice(0, limit) : normalized;
  const remaining = normalized.length - visible.length;

  if (!normalized.length) return null;

  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      aria-label="标签"
    >
      {visible.map((item, index) => {
        const tag = typeof item === "string" ? { label: item } : item;
        const Icon = tag.icon;

        return (
          <span
            key={`${typeof tag.label === "string" ? tag.label : "tag"}-${index}`}
            className={cn(
              "inline-flex min-h-6 max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium leading-none",
              "border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)",
              tag.className,
            )}
            title={typeof tag.label === "string" ? tag.label : undefined}
          >
            {Icon && <Icon className="size-3 shrink-0" aria-hidden />}
            <span className="max-w-[10rem] truncate">{tag.label}</span>
          </span>
        );
      })}

      {remaining > 0 && (
        <span
          className={cn(
            "inline-flex min-h-6 items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium leading-none",
            "border-(--color-border) bg-(--color-surface-muted) text-(--color-text-secondary)",
          )}
          title={normalized
            .slice(visible.length)
            .map((item) => (typeof item === "string" ? item : item.label))
            .filter((label): label is string => typeof label === "string")
            .join("、")}
        >
          +{remaining}
        </span>
      )}
    </div>
  );
}
