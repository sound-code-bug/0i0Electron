import type { ReactNode } from "react";
import {
  ImageIcon,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { LABEL, type SceneItem } from "@/stores/scenesStore";

export function SceneCard({
  item,
  onClick,
  onEdit,
}: {
  item: SceneItem;
  onClick: () => void;
  onEdit: () => void;
}) {
  const hue = item.name ? (item.name.charCodeAt(0) * 7) % 360 : 200;

  return (
    <div onClick={onClick} className="group cursor-pointer">
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-(--color-surface-muted)">
        {item.image ? (
          <img
            src={item.image}
            alt=""
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{
              background: `linear-gradient(160deg, color-mix(in srgb, hsl(${hue} 45% 60%) 20%, var(--color-surface-muted)), color-mix(in srgb, hsl(${(hue + 40) % 360} 50% 60%) 12%, var(--color-surface-muted)))`,
            }}
          >
            <ImageIcon className="size-6 text-(--color-text-secondary)" />
          </div>
        )}

        <span className="absolute left-2.5 top-2.5 rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-medium text-white/90">
          {LABEL[item.category]}
        </span>
        {item.auditStatus === 1 && (
          <span className="absolute right-2.5 top-2.5 rounded-md bg-black/35 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-300">
            审核中
          </span>
        )}

        <div className="absolute inset-0 flex items-end justify-end gap-1 bg-gradient-to-t from-black/70 via-black/0 to-black/0 p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <IconButton title="编辑" onClick={onEdit}>
            <Pencil className="size-3.5" />
          </IconButton>
          <IconButton title="删除" danger>
            <Trash2 className="size-3.5" />
          </IconButton>
        </div>
      </div>

      <div className="mt-2.5 px-0.5">
        <h3 className="truncate text-[13px] font-medium text-(--color-text-primary)">
          {item.name}
        </h3>
        <p className="mt-0.5 truncate text-[11.5px] text-(--color-text-secondary)">
          {item.description || "暂无描述"}
        </p>
        <div className="mt-1.5 flex items-center gap-1 text-[10.5px] text-(--color-text-secondary)">
          <MessageCircle className="size-3" />
          <span className="tabular-nums">{item.useCount}</span>
        </div>
      </div>
    </div>
  );
}

function IconButton({
  title,
  danger,
  onClick,
  children,
}: {
  title: string;
  danger?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      className={
        "flex size-7 items-center justify-center rounded-md text-white backdrop-blur-sm transition-colors " +
        (danger
          ? "bg-black/40 hover:bg-red-500/80"
          : "bg-black/40 hover:bg-black/70")
      }
    >
      {children}
    </button>
  );
}

export function SceneSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="animate-pulse">
          <div className="aspect-[4/5] w-full rounded-xl bg-(--color-surface-muted)" />
          <div className="mt-2.5 h-3 w-2/3 rounded bg-(--color-surface-muted)" />
          <div className="mt-1.5 h-3 w-full rounded bg-(--color-surface-muted)" />
        </div>
      ))}
    </div>
  );
}

export function SceneEmpty({
  keyword,
  onAction,
}: {
  keyword: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-32 text-center">
      <p className="text-[13px] text-(--color-text-secondary)">
        {keyword ? "没有找到匹配的创作" : "还没有创作"}
      </p>
      <button
        type="button"
        onClick={onAction}
        className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-(--color-surface-muted) px-3.5 text-[12px] font-medium text-(--color-text-primary) transition-colors hover:bg-(--color-sidebar-hover)"
      >
        <Plus className="size-3.5" />
        开始创作
      </button>
    </div>
  );
}