import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ListOrdered,
  Paperclip,
  Pencil,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react";

export interface QueuedMessageItem {
  id: string;
  text: string;
  createdAt: number;
  attachmentCount: number;
  reason?: "generating" | "sleeping";
}

interface QueuedMessagesProps {
  items: QueuedMessageItem[];
  onEdit: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onSendNow: (id: string) => void;
}

/**
 * 生成中的消息队列：默认只显示「N 条排队消息」，点击展开具体内容。
 * 生成结束后由 useDialogueChat 按顺序自动发送。
 */
export default function QueuedMessages({
  items,
  onEdit,
  onRemove,
  onSendNow,
}: QueuedMessagesProps) {
  const [expanded, setExpanded] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (items.length === 0) {
      setExpanded(false);
      setEditingId("");
      setDraft("");
      return;
    }
    if (editingId && !items.some((item) => item.id === editingId)) {
      setEditingId("");
      setDraft("");
    }
  }, [editingId, items]);

  if (items.length === 0) return null;

  const sleepingOnly = items.every((item) => item.reason === "sleeping");
  const hasSleeping = items.some((item) => item.reason === "sleeping");
  const summary = sleepingOnly ? "她睡着时收到" : "生成完成后自动发送";
  const subtitle = sleepingOnly
    ? "醒来后自动回复"
    : hasSleeping
      ? "含睡着时的消息，醒来后发送"
      : summary;

  const saveEdit = (id: string) => {
    const text = draft.trim();
    if (!text) return;
    onEdit(id, text);
    setEditingId("");
    setDraft("");
  };

  const renderItem = (item: QueuedMessageItem, index: number) => {
    const editing = editingId === item.id;
    return (
      <div
        key={item.id}
        className="border-b border-(--dlg-border-soft) px-3 py-2.5 last:border-b-0"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-[10px] tabular-nums text-(--dlg-text-muted)">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            {editing ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  saveEdit(item.id);
                }}
              >
                <textarea
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={2}
                  className="w-full resize-none rounded-lg border border-(--dlg-border) bg-(--dlg-bg) px-2.5 py-2 text-[12px] leading-relaxed text-(--dlg-text) outline-none focus:border-(--dlg-accent-text)"
                />
                <div className="mt-1.5 flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId("");
                      setDraft("");
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-(--dlg-text-muted) hover:bg-(--dlg-hover)"
                  >
                    <X className="size-3" />
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-(--dlg-accent-text)/10 px-2 text-[11px] font-medium text-(--dlg-accent-text) disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Check className="size-3" />
                    保存
                  </button>
                </div>
              </form>
            ) : (
              <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-(--dlg-text)">
                {item.text || "（仅附件）"}
              </p>
            )}
            {item.attachmentCount > 0 && (
              <p className="mt-1 flex items-center gap-1 text-[10px] text-(--dlg-text-faint)">
                <Paperclip className="size-3" aria-hidden="true" />
                {item.attachmentCount} 个附件
              </p>
            )}
            {!editing && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(item.id);
                    setDraft(item.text);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                >
                  <Pencil className="size-3" />
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => onSendNow(item.id)}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-(--dlg-accent-text)/10 px-2 text-[11px] font-medium text-(--dlg-accent-text) transition-colors hover:bg-(--dlg-accent-text)/15"
                >
                  <SendHorizontal className="size-3" />
                  发送（插队）
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-(--dlg-text-faint) transition-colors hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="size-3" />
                  删除
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // A single queued message is shown directly so it can be edited, removed or
  // sent ahead without opening an extra disclosure panel.
  if (items.length === 1) {
    return (
      <div className="mb-2" data-slot="queued-messages">
        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10.5px] text-(--dlg-text-faint)">
          <ListOrdered className="size-3 text-(--color-accent)" />
          <span>下一条消息 · {subtitle}</span>
        </div>
        <div className="overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) shadow-sm">
          {renderItem(items[0], 0)}
        </div>
      </div>
    );
  }

  return (
    <div className="mb-2" data-slot="queued-messages">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-(--dlg-border) bg-(--dlg-panel) px-2.5 py-1.5 text-[11px] text-(--dlg-text-muted) backdrop-blur-xl transition-colors hover:text-(--dlg-text)"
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
      {expanded && (
        <div className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45">
          {items.map(renderItem)}
        </div>
      )}
    </div>
  );
}
