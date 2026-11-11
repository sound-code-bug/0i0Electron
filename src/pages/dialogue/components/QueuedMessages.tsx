import { useEffect, useState } from "react";
import { ChevronDown, ListOrdered, Paperclip, X } from "lucide-react";

export interface QueuedMessageItem {
  id: string;
  text: string;
  createdAt: number;
  attachmentCount: number;
  reason?: "generating" | "sleeping";
}

interface QueuedMessagesProps {
  items: QueuedMessageItem[];
  onRemove: (id: string) => void;
  onClear: () => void;
}

/**
 * 生成中的消息队列：默认只显示「N 条排队消息」，点击展开具体内容。
 * 生成结束后由 useDialogueChat 按顺序自动发送。
 */
export default function QueuedMessages({
  items,
  onRemove,
  onClear,
}: QueuedMessagesProps) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (items.length === 0) setExpanded(false);
  }, [items.length]);

  if (items.length === 0) return null;

  const sleepingOnly = items.every((item) => item.reason === "sleeping");
  const hasSleeping = items.some((item) => item.reason === "sleeping");
  const summary = sleepingOnly ? "她睡着时收到" : "生成完成后自动发送";
  const subtitle = sleepingOnly
    ? "醒来后自动回复"
    : hasSleeping
      ? "含睡着时的消息，醒来后发送"
      : summary;

  return (
    <div className="mb-2" data-slot="queued-messages">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-2.5 py-1.5 text-[11px] text-(--dlg-text-muted) backdrop-blur-xl transition-colors hover:text-(--dlg-text)"
        >
          <ListOrdered
            className="size-3.5 shrink-0 text-(--color-accent)"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="shrink-0 font-medium text-(--dlg-text)">
            {sleepingOnly
              ? `${items.length} 条消息待她醒来`
              : `${items.length} 条排队消息`}
          </span>
          <span className="min-w-0 truncate opacity-70">{subtitle}</span>
          <ChevronDown
            className={`ml-auto size-3.5 shrink-0 transition-transform ${
              expanded ? "" : "-rotate-90"
            }`}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          onClick={onClear}
          className="shrink-0 cursor-pointer rounded-md px-1.5 py-1 text-[10.5px] text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          清空
        </button>
      </div>

      {expanded && (
        <div className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45">
          {items.map((item, index) => (
            <div
              key={item.id}
              className="group/q flex items-start gap-2 border-b border-(--dlg-border-soft) px-2.5 py-2 last:border-b-0"
            >
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-[10px] tabular-nums text-(--dlg-text-muted)">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-(--dlg-text-muted)">
                  {item.text || "（仅附件）"}
                </p>
                {item.attachmentCount > 0 && (
                  <p className="mt-0.5 flex items-center gap-1 text-[10px] text-(--dlg-text-faint)">
                    <Paperclip className="size-3" aria-hidden="true" />
                    {item.attachmentCount} 个附件
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label="移除这条排队消息"
                title="移除这条排队消息"
                className="mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
