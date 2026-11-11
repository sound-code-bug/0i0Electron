import { useState } from "react";
import { ChevronDown, ChevronRight, MessageCircle, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DialogueConversation } from "../data";
import {
  getConversationDisplay,
  getConversationPreview,
} from "../utils/conversation-display";
import ConversationAvatar from "./ConversationAvatar";

interface ConversationQuickMenuProps {
  conversations: DialogueConversation[];
  activeId: string;
  onSelect: (id: string) => void;
  /** 展开完整会话列表 */
  onExpand: () => void;
  onCreate: () => void;
}

/**
 * 会话列表收起后的入口：顶栏头像。
 *
 * 点击重新展开列表；悬停直接查看最近聊天并切换。
 * 放在顶栏而不是浮在消息上，窄窗口也不会盖住内容。
 */
export default function ConversationQuickMenu({
  conversations,
  activeId,
  onSelect,
  onExpand,
  onCreate,
}: ConversationQuickMenuProps) {
  const [hovered, setHovered] = useState(false);
  const active = conversations.find((item) => item.id === activeId);
  const recent = conversations.slice(0, 6);
  const totalUnread = conversations.reduce(
    (sum, item) => sum + Math.max(0, item.unread),
    0,
  );

  return (
    <div
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={onExpand}
        aria-label="展开会话列表"
        aria-expanded={hovered}
        title="展开会话列表 · 悬停查看最近聊天"
        className="group/avatar relative grid size-8 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/40"
      >
        {active ? (
          <ConversationAvatar conversation={active} size="md" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full border border-dashed border-(--dlg-border-strong)/60 text-(--dlg-text-muted)">
            <MessageCircle className="size-3.5" strokeWidth={1.7} />
          </span>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full border border-(--dlg-border) bg-(--dlg-panel) text-(--dlg-text-muted) shadow-sm">
          <ChevronDown className="size-2.5" strokeWidth={2} />
        </span>
        {totalUnread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-(--color-accent) px-0.5 text-[8px] font-semibold leading-none text-white ring-2 ring-(--dlg-panel)">
            {totalUnread > 9 ? "9+" : totalUnread}
          </span>
        )}
      </button>

      {hovered && (
        <div className="absolute left-0 top-full z-50 w-[min(320px,calc(100vw-24px))] pt-2">
          <div className="dialogue-popover w-full overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-panel) shadow-2xl backdrop-blur-2xl">
            <div className="flex items-start justify-between gap-3 px-4 pb-2.5 pt-3.5">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold tracking-[-0.01em] text-(--dlg-text)">
                最近聊天
              </p>
              <p className="mt-0.5 text-[9.5px] text-(--dlg-text-faint)">
                悬停查看，点击直接切换
              </p>
            </div>
            <button
              type="button"
              onClick={onExpand}
              className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
            >
              全部
              <ChevronRight className="size-3" strokeWidth={1.8} />
            </button>
          </div>

          <ul className="dialogue-scroll max-h-[min(52vh,400px)] overflow-y-auto px-1.5 pb-1">
            {recent.map((conversation) => {
              const display = getConversationDisplay(conversation);
              const isActive = conversation.id === activeId;
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(conversation.id);
                      setHovered(false);
                    }}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-150",
                      isActive
                        ? "bg-(--dlg-surface-strong)"
                        : "hover:bg-(--dlg-hover)",
                    )}
                  >
                    <ConversationAvatar conversation={conversation} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-[11.5px]",
                            isActive
                              ? "font-semibold text-(--dlg-text)"
                              : "font-medium text-(--dlg-text-mid)",
                          )}
                        >
                          {display.title}
                        </span>
                        <span className="shrink-0 text-[9px] tabular-nums text-(--dlg-text-faint)">
                          {conversation.time}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-[10.5px] text-(--dlg-text-muted)">
                          {getConversationPreview(conversation)}
                        </span>
                        {conversation.unread > 0 && (
                          <span className="flex h-3.5 min-w-3.5 shrink-0 items-center justify-center rounded-full bg-(--color-accent) px-1 text-[8px] font-semibold leading-none text-white">
                            {conversation.unread > 9 ? "9+" : conversation.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {recent.length === 0 && (
              <li className="px-3 py-8 text-center text-[11px] text-(--dlg-text-muted)">
                还没有会话
              </li>
            )}
          </ul>

            <div className="border-t border-(--dlg-border-soft) p-2">
              <button
                type="button"
                onClick={onCreate}
                className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                <Plus className="size-3.5" strokeWidth={1.8} />
                发起新会话
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
