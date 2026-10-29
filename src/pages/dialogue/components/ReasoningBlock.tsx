import { memo, useDeferredValue } from 'react'
import { ChevronDown } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { normalizeMarkdownSource, SAFE_REHYPE_PLUGINS } from '@/utils/markdown'

interface ReasoningBlockProps {
  /** 消息 id（折叠状态以消息 id 为键） */
  messageId: string
  /** 思考过程文本 */
  reasoning: string
  /** 是否处于流式输出（由调用方决定初始展开状态） */
  streaming?: boolean
  /** 用户是否手动展开 */
  expanded: boolean
  onToggle: (messageId: string) => void
}

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => (
    <p className="mb-1.5 whitespace-pre-wrap last:mb-0">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="mb-1.5 ml-4 list-disc space-y-0.5">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-1.5 ml-4 list-decimal space-y-0.5">{children}</ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  h1: ({ children }) => (
    <h1 className="mb-1.5 text-sm font-semibold">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-1.5 text-[13px] font-semibold">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-1 text-xs font-semibold">{children}</h3>
  ),
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ({ children, className }) => (
    <code className={`rounded bg-(--color-bg-secondary) px-1 py-0.5 font-mono ${className ?? ''}`}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="mb-1.5 overflow-x-auto rounded border border-(--color-border) bg-(--color-bg-secondary) p-2 font-mono">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="mb-1.5 border-l-2 border-(--color-border) pl-2 italic opacity-80">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="mb-1.5 overflow-x-auto">
      <table className="w-full min-w-max border-collapse">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-(--color-border) bg-(--color-bg-secondary) px-1.5 py-1 text-left font-medium">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-(--color-border) px-1.5 py-1">{children}</td>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-(--color-accent) underline underline-offset-2"
    >
      {children}
    </a>
  ),
}

/**
 * 思考过程折叠块。
 * 点击标题可展开/收起；实时思考块由父组件控制初始展开状态。
 */
export default memo(function ReasoningBlock({
  messageId,
  reasoning,
  streaming,
  expanded,
  onToggle,
}: ReasoningBlockProps) {
  const show = expanded
  // 流式期间用低优先级值驱动 Markdown 解析，避免每个 token 都阻塞交互；
  // 流式结束后立即使用最终文本，确保尾部格式完整。
  const deferredReasoning = useDeferredValue(reasoning)
  const renderedReasoning = streaming ? deferredReasoning : reasoning

  return (
    <div className="w-full max-w-full">
      <button
        type="button"
        onClick={() => onToggle(messageId)}
        aria-expanded={show}
        className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-(--dlg-border) bg-(--dlg-surface)/70 px-2.5 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/45 hover:text-(--dlg-text)"
      >
        <ChevronDown className={`size-3 transition-transform ${show ? '' : '-rotate-90'}`} />
        {show ? '收起思考过程' : '思考过程'}
      </button>
      {show && (
        /* 限高 + 内部滚动：思考文本通常很长，流式逐 token 全量重排是布局大头，
           固定最大高度后重排成本有界，界面不再被长思考文本拖卡 */
        <div className="markdown-body mt-2 max-h-60 overflow-y-auto break-words rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45 px-3 py-2 text-[12px] leading-relaxed text-(--dlg-text-muted)">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={SAFE_REHYPE_PLUGINS}
            components={MARKDOWN_COMPONENTS}
          >
            {normalizeMarkdownSource(renderedReasoning)}
          </ReactMarkdown>
        </div>
      )}
    </div>
  )
})
