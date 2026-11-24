import type { MouseEvent } from "react";
import { BellRing, LoaderCircle, MessageCircleQuestion, Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DialogueConversation } from "../data";
import { getConversationDisplay, getConversationPreview } from "../utils/conversation-display";
import { formatTime } from "../utils/format";
import ConversationAvatar from "./ConversationAvatar";

interface ConversationItemProps {
  conversation: DialogueConversation;
  active: boolean;
  wechat?: boolean;
  /** 已置顶：标题前显示小图钉，并保持列表靠前 */
  pinned?: boolean;
  /** 该会话的后台请求仍在运行。 */
  generating?: boolean;
  /** 该会话正在等待用户选择或确认。 */
  waitingForInteraction?: boolean;
  onClick: () => void;
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
}

export default function ConversationItem({
  conversation,
  active,
  wechat = false,
  pinned = false,
  generating = false,
  waitingForInteraction = false,
  onClick,
  onContextMenu,
}: ConversationItemProps) {
  const display = getConversationDisplay(conversation);
  const preview = getConversationPreview(conversation);
  const unread = Math.max(0, conversation.unread);
  // 接口给的是 "Y-m-d H:i:s" 原始时间，直接渲染会顶掉标题；本地新消息写的是「刚刚」，
  // formatTime 解析失败时会原样返回，两种情况都能正常显示。
  const timeLabel = formatTime(conversation.time);

  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      aria-current={active ? "page" : undefined}
      title={display.title}
      className={cn(
        "group relative flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left",
        "transition-colors duration-150 outline-none",
        "focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
        active
          ? "bg-(--dlg-surface-strong) shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
          : "hover:bg-(--dlg-hover)",
      )}
    >
      {active && (
        <span
          className="absolute inset-y-2.5 left-0 w-[2px] rounded-full"
          style={{
            background: display.color,
            boxShadow: `0 0 10px color-mix(in srgb, ${display.color} 60%, transparent)`,
          }}
          aria-hidden="true"
        />
      )}

      <div className="relative">
        <ConversationAvatar conversation={conversation} size="lg" />
        {unread > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-(--color-accent) ring-2 ring-(--dlg-panel)"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {pinned && (
            <Pin
              className="size-3 shrink-0 text-(--dlg-text-faint)"
              strokeWidth={1.8}
              aria-label="已置顶"
            />
          )}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[12.5px] leading-4",
              active
                ? "font-semibold text-(--dlg-text)"
                : "font-medium text-(--dlg-text-mid)",
            )}
          >
            {display.title}
          </span>
          {wechat && (
            <span className="shrink-0 rounded-[4px] bg-[#07c160]/12 px-1 py-px text-[9px] font-medium text-[#07c160]">
              微信
            </span>
          )}
          <span className="shrink-0 text-[10px] tabular-nums text-(--dlg-text-faint)">
            {timeLabel}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-2">
          {(generating || waitingForInteraction) && (
            <span
              className={cn(
                "inline-flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4",
                waitingForInteraction
                  ? "text-amber-600"
                  : "text-(--dlg-accent-text)",
              )}
              aria-label={
                waitingForInteraction ? "等待你的选择" : "正在后台生成回复"
              }
            >
              {waitingForInteraction ? (
                <MessageCircleQuestion
                  className="size-3 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                <LoaderCircle
                  className="size-3 shrink-0 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">
                {waitingForInteraction ? "等待你的选择…" : "正在生成…"}
              </span>
            </span>
          )}
          {!generating && !waitingForInteraction && (
            <p className="min-w-0 flex-1 truncate text-[11px] leading-4 text-(--dlg-text-muted)">
              {preview}
            </p>
          )}
          {conversation.proactiveEnabled && (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-(--color-accent)/10 px-1.5 py-px text-[9px] font-medium text-(--color-accent)"
              title="主动回复已开启"
              aria-label="主动回复已开启"
            >
              <BellRing className="size-2.5" strokeWidth={2} aria-hidden="true" />
              主动回复
            </span>
          )}
          {unread > 0 && (
            <span className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-(--color-accent) px-1 text-[9px] font-semibold tabular-nums leading-none text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
