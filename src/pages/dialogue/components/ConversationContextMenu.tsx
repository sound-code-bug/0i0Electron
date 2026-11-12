import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eraser, Pin, PinOff, Sparkles, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ConversationMenuAnchor {
  id: string;
  x: number;
  y: number;
}

interface ConversationContextMenuProps {
  anchor: ConversationMenuAnchor;
  /** 当前会话是否已置顶，决定菜单显示「置顶」还是「取消置顶」 */
  pinned: boolean;
  onClose: () => void;
  onTogglePin: () => void;
  onStartProactive: () => void;
  onClearHistory: () => void;
  onDelete: () => void;
}

const MENU_WIDTH = 188;

/** 会话列表右键菜单：置顶 / 主动回复 / 清空记录 / 删除 */
export default function ConversationContextMenu({
  anchor,
  pinned,
  onClose,
  onTogglePin,
  onStartProactive,
  onClearHistory,
  onDelete,
}: ConversationContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: anchor.x, top: anchor.y });

  // 先按估算尺寸摆一次，挂载后再按真实尺寸收敛，保证不会溢出窗口。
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
    window.addEventListener("wheel", closeOnViewportChange, { capture: true, passive: true });
    return () => {
      document.removeEventListener("mousedown", onPointerDown, true);
      document.removeEventListener("contextmenu", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("wheel", closeOnViewportChange, { capture: true });
    };
  }, [onClose]);

  const itemClass =
    "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-[7px] text-left text-[12px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text) focus-visible:bg-(--dlg-hover) focus-visible:text-(--dlg-text) focus-visible:outline-none";

  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="会话操作"
      style={{ left: position.left, top: position.top, width: MENU_WIDTH }}
      className={cn(
        "fixed z-[80] rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1",
        "shadow-[0_18px_48px_-16px_rgba(0,0,0,0.45)] backdrop-blur-2xl",
      )}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={run(onTogglePin)}
      >
        {pinned ? (
          <PinOff className="size-3.5" strokeWidth={1.8} />
        ) : (
          <Pin className="size-3.5" strokeWidth={1.8} />
        )}
        {pinned ? "取消置顶" : "置顶会话"}
      </button>

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={run(onStartProactive)}
      >
        <Sparkles className="size-3.5" strokeWidth={1.8} />
        开始主动回复
      </button>

      <div className="mx-1 my-1 h-px bg-(--dlg-border-soft)" />

      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={run(onClearHistory)}
      >
        <Eraser className="size-3.5" strokeWidth={1.8} />
        清空聊天记录
      </button>

      <button
        type="button"
        role="menuitem"
        className={cn(itemClass, "text-[#e5484d] hover:bg-red-500/10 hover:text-[#ff6369]")}
        onClick={run(onDelete)}
      >
        <Trash2 className="size-3.5" strokeWidth={1.8} />
        删除会话
      </button>
    </div>,
    document.body,
  );
}




