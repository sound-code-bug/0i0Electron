import { useEffect, useState, type ReactNode } from "react";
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
  mode?: "insert" | "wait";
}

interface QueuedMessagesProps {
  items: QueuedMessageItem[];
  onEdit: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onSendNow: (id: string) => void;
}

/**
 * 单行操作按钮：只放图标，文案走 title / aria-label，悬停才出现。
 * 队列面板是窄条（约 560px），三个文字按钮会把消息正文挤成两行，
 * 所以正文只占一行截断，操作区固定在右侧。
 */
function QueueAction({
  label,
  onClick,
  tone = "muted",
  children,
}: {
  label: string;
  onClick: () => void;
  tone?: "muted" | "accent" | "danger";
  children: ReactNode;
}) {
  const toneClass =
    tone === "accent"
      ? "text-(--dlg-accent-text) hover:bg-(--dlg-accent-text)/12 hover:text-(--dlg-accent-text)"
      : tone === "danger"
        ? "text-(--dlg-text-faint) hover:bg-red-500/10 hover:text-red-500"
        : "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)";

  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors ${toneClass}`}
    >
      {children}
    </button>
  );
}

/**
 * 生成中的消息队列：默认只显示「N 条排队消息」，点击展开具体内容。
 * 生成结束后由 useDialogueChat 按顺序自动发送。
 *
 * 展开后每条消息压成一行：序号 + 正文（超出截断，悬停看全文）+ 右侧三个图标操作。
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
  const insertedOnly = items.every((item) => item.mode === "insert");
  const hasInserted = items.some((item) => item.mode === "insert");
  const summary = sleepingOnly
    ? "她睡着时收到"
    : insertedOnly
      ? "已插入对话，当前任务结束后回复"
      : "生成完成后自动发送";
  const subtitle = sleepingOnly
    ? "醒来后自动回复"
    : hasSleeping
      ? "含睡着时的消息，醒来后发送"
      : hasInserted
        ? "含已插入对话的消息"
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

    if (editing) {
      return (
        <div
          key={item.id}
          className="border-b border-(--dlg-border-soft) px-2.5 py-2 last:border-b-0"
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveEdit(item.id);
            }}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-[10px] tabular-nums text-(--dlg-text-muted)">
                {index + 1}
              </span>
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
                className="min-w-0 flex-1 resize-none rounded-lg border border-(--dlg-border) bg-(--dlg-bg) px-2.5 py-1.5 text-[12px] leading-relaxed text-(--dlg-text) outline-none focus:border-(--dlg-accent-text)"
              />
              <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                <QueueAction
                  label="保存"
                  tone="accent"
                  onClick={() => saveEdit(item.id)}
                >
                  <Check className="size-3.5" />
                </QueueAction>
                <QueueAction
                  label="取消"
                  onClick={() => {
                    setEditingId("");
                    setDraft("");
                  }}
                >
                  <X className="size-3.5" />
                </QueueAction>
              </div>
            </div>
          </form>
        </div>
      );
    }

    return (
      <div
        key={item.id}
        className="flex items-center gap-2 border-b border-(--dlg-border-soft) px-2.5 py-1.5 last:border-b-0"
      >
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-[10px] tabular-nums text-(--dlg-text-muted)">
          {index + 1}
        </span>

        <span
          className="min-w-0 flex-1 truncate text-[12px] leading-5 text-(--dlg-text)"
          title={item.text || "（仅附件）"}
        >
          {item.mode === "insert" && (
            <span className="mr-1.5 rounded border border-(--color-accent)/30 bg-(--color-accent)/8 px-1 py-0.5 text-[9px] text-(--color-accent-text)">
              已插入
            </span>
          )}
          {item.text || "（仅附件）"}
        </span>

        {item.attachmentCount > 0 && (
          <span
            className="flex shrink-0 items-center gap-0.5 text-[10px] text-(--dlg-text-faint)"
            title={`${item.attachmentCount} 个附件`}
          >
            <Paperclip className="size-3" aria-hidden="true" />
            {item.attachmentCount}
          </span>
        )}

        <div className="flex shrink-0 items-center gap-0.5">
          <QueueAction
            label="编辑"
            onClick={() => {
              setEditingId(item.id);
              setDraft(item.text);
            }}
          >
            <Pencil className="size-3.5" />
          </QueueAction>
          <QueueAction
            label="立即发送（会停止当前任务）"
            tone="accent"
            onClick={() => onSendNow(item.id)}
          >
            <SendHorizontal className="size-3.5" />
          </QueueAction>
          <QueueAction
            label="删除"
            tone="danger"
            onClick={() => onRemove(item.id)}
          >
            <Trash2 className="size-3.5" />
          </QueueAction>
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
