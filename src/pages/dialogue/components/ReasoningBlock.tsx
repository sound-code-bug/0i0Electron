import { ChevronDown, Sparkles } from 'lucide-react'

interface ReasoningBlockProps {
  expanded?: boolean;
  messageId?: string;
  onToggle?: (messageId: string) => void;
  reasoning?: string;
  streaming?: boolean;
  inline?: boolean;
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
  inline = false,
}: ReasoningBlockProps) {
  const text = String(reasoning ?? '').trim()
  if (!text) return null

  const open = streaming || expanded

  /*
   * 宽度不跟内容走。
   *
   * 原来是 w-fit：思考短就窄、长就撑到 88%，同一屏里每条回复的思考块
   * 宽度都不一样，和下面的正文气泡也对不齐。现在占满父级宽度，
   * 由父级统一约束（消息气泡是 75%，等待态是 85%）。
   */
  return (
    <div className={inline ? 'contents' : 'w-full'}>
      <button
        type="button"
        onClick={() => onToggle?.(messageId ?? '')}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10.5px] leading-none text-(--dlg-text-muted)/70 transition-colors hover:bg-(--dlg-surface)/60 hover:text-(--dlg-text-muted)"
      >
        <Sparkles className="size-2.5 text-(--color-accent)/45" aria-hidden="true" />
        <span>思考过程</span>
        {streaming ? (
          <span className="animate-pulse opacity-60">· 正在想</span>
        ) : null}
        <ChevronDown
          className={`size-2.5 opacity-45 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
          <div
            className={`mt-0.5 max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-r-md border-l border-(--dlg-border-soft) py-1 pl-2 pr-1 text-[11px] leading-[1.7] text-(--dlg-text-muted)/75 ${
              inline ? 'w-full basis-full' : ''
            }`}
          >
            {text}
          </div>
        )}
    </div>
  )
}
