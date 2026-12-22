import { useEffect, useRef } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { visibleReasoning } from '../utils/reasoning-display'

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
 * 推理文本不参与正文：它是模型开口前的判断，默认展开，点按钮才折起。
 * 之前这个组件默认折叠，用户只能等回复结束再点开看推理，等待期间反而
 * 只盯着一行「让我想想…」；现在默认展开，流式期间自动跟随。
 */
export default function ReasoningBlock({
  expanded = true,
  messageId,
  onToggle,
  reasoning = '',
  streaming = false,
  inline = false,
}: ReasoningBlockProps) {
  const text = visibleReasoning(reasoning ?? '')

  // 默认展开；只有调用方传 expanded={false} 才折叠。
  // 原来的 open = streaming || expanded 会在收尾后（streaming=false、
  // expanded=false）把内容折起，用户得等回复完成才看到「思考过程」按钮。
  const open = expanded
  // 流式期间高度锁死，内容超出时内部滚到底，跟得上推理又不把页面顶高
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (streaming && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight
    }
  }, [text, streaming])

  if (!text) return null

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
          <span className="animate-pulse opacity-60">· 还在想</span>
        ) : null}
        <ChevronDown
          className={`size-2.5 opacity-45 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        /*
         * 高度策略：生成期间固定高度，收尾后按内容自适应但不塌到很小。
         *
         * 之前只有 max-h，推理每来一段就把容器顶高一截，流式全程都在长，
         * 收尾又从大高度塌回折叠高度，用户看到消息区一闪一闪。
         * 现在 streaming 阶段锁死 132px（多出的内容内部滚动），高度恒定；
         * 收尾后至少 132px、最多 320px，短推理不塌陷、长推理才平缓长开。
         */
        <div
          ref={bodyRef}
          className={`mt-0.5 overflow-y-auto whitespace-pre-wrap rounded-r-md border-l border-(--dlg-border-soft) py-1 pl-2 pr-1 text-[11px] leading-[1.7] text-(--dlg-text-muted)/75 
          ${streaming ? 'h-33' : 'max-h-80'} 
          ${inline ? 'w-full basis-full' : ''}`}
        >
          {text}
        </div>
      )}
    </div>
  )
}
