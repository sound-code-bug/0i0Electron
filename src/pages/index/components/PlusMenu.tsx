import { useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Swords, User } from "lucide-react";
import { LABEL, type SceneItem } from "@/stores/scenesStore";
import type { PanelPosition } from "./EmojiPanel";

export const PLUS_MENU_WIDTH = 268;

/** 可选择的创作类型筛选 */
const TABS = [
  { key: "all", label: "全部" },
  { key: "role", label: "角色" },
  { key: "plot", label: "剧情" },
  { key: "skill", label: "技能" },
] as const;

const KIND_ICON: Record<number, typeof User> = {
  1: User,
  2: BookOpen,
  3: Swords,
};

/** 类型 key 与 category 数值的对应 */
const KIND_VALUE: Record<string, number | null> = {
  all: null,
  role: 1,
  plot: 2,
  skill: 3,
};

interface PlusMenuProps {
  open: boolean;
  position: PanelPosition | null;
  panelRef: RefObject<HTMLDivElement | null>;
  items: SceneItem[];
  selectedIds: number[];
  onPick: (item: SceneItem) => void;
}

export default function PlusMenu({
  open,
  position,
  panelRef,
  items,
  selectedIds,
  onPick,
}: PlusMenuProps) {
  const [kind, setKind] = useState<string>("all");

  if (!open || !position) return null;

  const category = KIND_VALUE[kind];
  const visible =
    category == null ? items : items.filter((i) => i.category === category);

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      style={{
        left: position.left,
        top: position.top,
        bottom: position.bottom,
      }}
      className="fixed z-50 w-[268px] rounded-[10px] border border-(--color-border) bg-(--color-surface-muted) p-1.5 shadow-xl"
    >
      {/* 类型筛选 */}
      <div className="flex items-center gap-0.5 px-0.5 pb-1.5">
        {TABS.map((tab) => {
          const active = tab.key === kind;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setKind(tab.key)}
              className={`rounded-md px-2 py-1 text-[11.5px] transition-colors ${
                active
                  ? "bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-sm"
                  : "text-(--color-text-secondary) hover:text-(--color-text-primary)"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 作品列表 */}
      <div className="max-h-[260px] overflow-y-auto">
        {visible.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11.5px] text-(--color-text-secondary)">
            还没有创作
          </p>
        ) : (
          visible.map((item) => {
            const Icon = KIND_ICON[item.category] ?? User;
            const picked = selectedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                title={`${LABEL[item.category]}：${item.name}`}
                onClick={() => onPick(item)}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                  picked
                    ? "bg-(--color-accent)/12 text-(--color-accent-text)"
                    : "hover:bg-(--color-bg-secondary)"
                }`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md ${
                    picked
                      ? "bg-(--color-accent)/15 text-(--color-accent)"
                      : "bg-(--color-bg-secondary) text-(--color-text-secondary)"
                  }`}
                >
                  <Icon className="size-3.5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-(--color-text-primary)">
                    {item.name}
                  </span>
                  <span className="block truncate text-[10.5px] text-(--color-text-secondary)">
                    {LABEL[item.category]}
                    {item.description ? ` · ${item.description}` : ""}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-[10.5px] ${
                    picked
                      ? "text-(--color-accent-text)"
                      : "text-(--color-text-secondary)"
                  }`}
                >
                  {picked ? "已选" : ""}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>,
    document.body,
  );
}
