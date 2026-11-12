import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ContentMenuAnchor {
  x: number;
  y: number;
}

export interface ContentMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface ContentContextMenuProps {
  anchor: ContentMenuAnchor;
  items: ContentMenuItem[];
  onClose: () => void;
}

const MENU_WIDTH = 176;

/** 对话内容右键菜单：图片复制、文字复制 */
export default function ContentContextMenu({
  anchor,
  items,
  onClose,
}: ContentContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: anchor.x, top: anchor.y });

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(anchor.x, window.innerWidth - rect.width - 8)),
      top: Math.max(8, Math.min(anchor.y, window.innerHeight - rect.height - 8)),
    });
  }, [anchor.x, anchor.y]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const closeOnViewportChange = () => onClose();

    document.addEventListener("mousedown", onPointerDown, true);
    document.addEventListener("contextmenu", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("wheel", closeOnViewportChange, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("mousedown", onPointerDown, true);
      document.removeEventListener("contextmenu", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("wheel", closeOnViewportChange, {
        capture: true,
      });
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="内容操作"
      style={{ left: position.left, top: position.top, width: MENU_WIDTH }}
      className={cn(
        "fixed z-[600] rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1",
        "shadow-[0_18px_48px_-16px_rgba(0,0,0,0.45)] backdrop-blur-2xl",
      )}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            item.onSelect();
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-[7px] text-left text-[12px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <item.icon className="size-3.5" strokeWidth={1.8} />
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
