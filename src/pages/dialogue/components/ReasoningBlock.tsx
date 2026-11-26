import { ChevronDown, Sparkles } from 'lucide-react'

interface ReasoningBlockProps {
  expanded?: boolean;
  messageId?: string;
  onToggle?: (messageId: string) => void;
  reasoning?: string;
  streaming?: boolean;
}

/**
 * 一轮回复里的思考过程。
 *
 * 推理文本不参与正文：它是模型开口前的判断，默认折叠，点开才看。
 * 之前这个组件直接 return null，于是「开了思考却看不到内容」——
 * 现在恢复成一行摘要 + 可展开原文，流式期间自动展开跟随。
 */
export default function ReasoningBlock({
  expanded = false,
  messageId,
  onToggle,
  reasoning = '',
  streaming = false,
}: ReasoningBlockProps) {
  const text = String(reasoning ?? '').trim()
  if (!text) return null

  const open = streaming || expanded

  return (
    <div className="w-fit max-w-[88%]">
      <button
        type="button"
        onClick={() => onToggle?.(messageId ?? '')}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1 rounded-full border border-(--dlg-border-soft) bg-(--dlg-surface)/70 px-2 py-[3px] text-[10.5px] text-(--dlg-text-muted) transition-colors hover:border-(--dlg-border) hover:text-(--dlg-text)"
      >
        <Sparkles className="size-3 text-(--color-accent)/70" aria-hidden="true" />
        <span>思考过程</span>
        {streaming ? (
          <span className="animate-pulse">正在想…</span>
        ) : (
          <span className="tabular-nums opacity-60">{text.length} 字</span>
        )}
        <ChevronDown
          className={`size-3 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="mt-1 max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-r-lg border-l-2 border-(--dlg-border) bg-(--dlg-surface)/40 py-1.5 pl-2.5 pr-2 text-[11.5px] leading-[1.75] text-(--dlg-text-muted)">
          {text}
        </div>
      )}
    </div>
  )
}
