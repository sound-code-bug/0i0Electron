import type { ChangeEvent, RefObject } from "react";
import {
  ArrowUp,
  BookOpen,
  Mic,
  Paperclip,
  Plus,
  Smile,
  Square,
  Swords,
  Trash2,
  User,
  X,
} from "lucide-react";
import { LABEL, type SceneItem } from "@/stores/scenesStore";

/** 创作类型对应的图标 */
const KIND_ICON: Record<number, typeof User> = {
  1: User,
  2: BookOpen,
  3: Swords,
};

interface ComposerToolbarProps {
  plusTriggerRef: RefObject<HTMLButtonElement | null>;
  emojiTriggerRef: RefObject<HTMLButtonElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  plusOpen: boolean;
  emojiOpen: boolean;
  listening: boolean;
  textLength: number;
  canClear: boolean;
  canSend: boolean;
  attachmentName: string;
  /** 已选中的创作，显示在输入框内 */
  picked: SceneItem[];
  onTogglePlus: () => void;
  onToggleEmoji: () => void;
  onToggleVoice: () => void;
  onClear: () => void;
  onAttachment: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: () => void;
  onRemovePicked: (id: number) => void;
  onPrimaryAction: () => void;
}

export default function ComposerToolbar({
  plusTriggerRef,
  emojiTriggerRef,
  fileInputRef,
  plusOpen,
  emojiOpen,
  listening,
  textLength,
  canClear,
  canSend,
  attachmentName,
  picked,
  onTogglePlus,
  onToggleEmoji,
  onToggleVoice,
  onClear,
  onAttachment,
  onRemoveAttachment,
  onRemovePicked,
  onPrimaryAction,
}: ComposerToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {/* 已选中的创作：以标签的形式显示在输入框内 */}
        {picked.map((item) => {
          const Icon = KIND_ICON[item.category] ?? User;
          return (
            <span
              key={item.id}
              title={`${LABEL[item.category]}：${item.name}`}
              className="inline-flex min-w-0 shrink items-center gap-1 rounded-md bg-(--color-accent)/12 px-1.5 py-0.5 text-[10px] text-(--color-accent-text)"
            >
              <Icon className="size-2.5 shrink-0" strokeWidth={1.8} />
              <span className="max-w-[140px] truncate">{item.name}</span>
              <button
                type="button"
                onClick={() => onRemovePicked(item.id)}
                aria-label={`移除 ${item.name}`}
                title={`移除 ${item.name}`}
                className="flex shrink-0 cursor-pointer items-center opacity-50 transition-opacity hover:opacity-100"
              >
                <X className="size-2.5" />
              </button>
            </span>
          );
        })}

        {attachmentName && (
          <span className="inline-flex min-w-0 shrink items-center gap-1 rounded-md bg-(--color-surface-muted) px-1.5 py-0.5 text-[10px] text-(--color-text-secondary)">
            <Paperclip className="size-2.5 shrink-0" />
            <span className="max-w-[140px] truncate">{attachmentName}</span>
            <button
              type="button"
              onClick={onRemoveAttachment}
              aria-label="移除附件"
              title="移除附件"
              className="flex shrink-0 cursor-pointer items-center opacity-50 transition-opacity hover:opacity-100"
            >
              <X className="size-2.5" />
            </button>
          </span>
        )}

        <div className="flex shrink-0 items-center gap-0.5">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={onAttachment}
          />
          <button
            type="button"
            ref={plusTriggerRef}
            onClick={onTogglePlus}
            aria-label="选择角色 / 剧情 / 技能"
            aria-haspopup="menu"
            aria-expanded={plusOpen}
            title="选择角色 / 剧情 / 技能"
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              plusOpen
                ? "bg-(--color-surface-muted) text-(--color-text-primary)"
                : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            }`}
          >
            <Plus
              className={`size-3.5 transition-transform duration-200 ${
                plusOpen ? "rotate-45" : ""
              }`}
              strokeWidth={1.8}
            />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="添加附件"
            title="添加附件"
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              attachmentName
                ? "bg-(--color-accent)/12 text-(--color-accent)"
                : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            }`}
          >
            <Paperclip className="size-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={onToggleVoice}
            aria-label={listening ? "停止语音输入" : "语音输入"}
            aria-pressed={listening}
            title={listening ? "停止语音输入" : "语音输入"}
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg transition-all ${
              listening
                ? "bg-(--color-accent)/12 text-(--color-accent) ring-1 ring-(--color-accent)/35"
                : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            }`}
          >
            <Mic className="size-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            ref={emojiTriggerRef}
            onClick={onToggleEmoji}
            aria-label="选择表情"
            aria-haspopup="menu"
            aria-expanded={emojiOpen}
            title="选择表情"
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              emojiOpen
                ? "bg-(--color-surface-muted) text-(--color-text-primary)"
                : "text-(--color-text-secondary) hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            }`}
          >
            <Smile className="size-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={!canClear}
            aria-label="清空内容"
            title="清空内容"
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Trash2 className="size-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden text-[10px] tabular-nums text-(--color-text-secondary) sm:block">
          {listening ? "正在聆听…" : `${textLength} 字`}
        </span>
        <button
          type="button"
          data-slot="home-send-button"
          className={`relative flex size-7 cursor-pointer items-center justify-center rounded-lg transition-all ${
            listening
              ? "scale-105 bg-(--color-accent) text-white shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-accent)_22%,transparent)]"
              : "bg-(--color-accent) text-white hover:bg-(--color-accent-hover) disabled:cursor-not-allowed disabled:opacity-30"
          }`}
          disabled={!listening && !canSend}
          onClick={onPrimaryAction}
          aria-label={listening ? "停止语音输入" : "发送消息"}
          aria-pressed={listening}
          title={listening ? "停止语音输入" : "发送消息"}
        >
          {listening ? (
            <Square className="size-3.5 fill-current" strokeWidth={1.8} />
          ) : (
            <ArrowUp className="size-4" strokeWidth={1.8} />
          )}
        </button>
      </div>
    </div>
  );
}
