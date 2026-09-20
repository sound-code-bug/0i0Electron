import type { RefObject } from "react";
import { createPortal } from "react-dom";

export const EMOJI_PANEL_WIDTH = 254;

export interface PanelPosition {
  left: number;
  top?: number;
  bottom?: number;
}

/** 表情面板可选表情，点击后插入到输入框光标处 */
const EMOJI_LIST = [
  "🙂", "😄", "😁", "😊", "🥰", "😍", "😘", "😜",
  "🤔", "😐", "😅", "😂", "🥲", "😭", "😢", "😤",
  "😡", "😱", "😴", "🤗", "🙄", "😳", "🤩", "😇",
  "👍", "👎", "👏", "🙏", "💪", "🤝", "✨", "🔥",
  "❤️", "💔", "🎉", "⭐", "🌸", "🌙", "☀️", "🍃",
];

interface EmojiPanelProps {
  open: boolean;
  position: PanelPosition | null;
  panelRef: RefObject<HTMLDivElement | null>;
  onPick: (emoji: string) => void;
}

export default function EmojiPanel({
  open,
  position,
  panelRef,
  onPick,
}: EmojiPanelProps) {
  if (!open || !position) return null;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      style={{
        left: position.left,
        top: position.top,
        bottom: position.bottom,
      }}
      className="fixed z-50 grid w-[254px] grid-cols-8 gap-0.5 rounded-[10px] border border-(--color-border) bg-(--color-surface-muted) p-1.5 shadow-xl"
    >
      {EMOJI_LIST.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onPick(emoji)}
          aria-label={`插入表情 ${emoji}`}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-base leading-none transition-colors hover:bg-(--color-bg-secondary)"
        >
          {emoji}
        </button>
      ))}
    </div>,
    document.body,
  );
}
