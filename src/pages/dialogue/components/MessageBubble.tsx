import { memo, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  RotateCcw,
  Timer,
  Wrench,
  X,
} from 'lucide-react'
import type { MessageView } from '../types'
import type { ToolRecord } from '../types'
import ReasoningBlock from './ReasoningBlock'
import { message } from '@/components/ui/message'
import { attachIdentity, attachUrl } from '@/utils/attach'
import { downloadImage, imageFileName } from '@/utils/download'
import { copyText } from '@/utils/clipboard'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  normalizeMarkdownSource,
  normalizeStandaloneImageMarkdown,
  SAFE_REHYPE_PLUGINS,
  stabilizeStreamingMarkdown,
} from '@/utils/markdown'
import { useStreamingText } from '@/hooks/use-streaming-text'
import { splitDialogueReplySegments } from '../utils/dialogue-data'
import { extractToolHistoryReply } from '../utils/tool-history'
import InteractionCard from './InteractionCard'
import ToolDetail from './ToolDetail'
import {
  isInteractionTool,
  useInteractionSnapshot,
} from '@/services/interaction-tools'
import "../style/index.scss"

/** 格式化耗时：毫秒起步，超过 1 秒转秒 */
function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}


interface MessageBubbleProps {
  message: MessageView
  /** 当前 Agent ID */
  agentId?: number
  /** 助手头像文字（会话标题首字符），avatarUrl 为空时兜底 */
  avatarText: string
  /** 助手头像图片地址，优先于 avatarText */
  avatarUrl?: string
  /** 用户头像图片地址 */
  userAvatar?: string
  /** 用户名称（昵称首字符兜底） */
  userName?: string
  /** 用户手动展开的思考过程消息 id 集合 */
  expandedReasoning: ReadonlySet<string>
  onToggleReasoning: (messageId: string) => void
  /** 重新生成（assistant 消息） */
  onRegenerate?: (messageId: string) => void
  /** 回复版本切换（prev / next） */
  onVersionChange?: (messageId: string, dir: 'prev' | 'next') => void
  /** 编辑用户消息并重新生成 */
  onEditMessage?: (messageId: string, content: string) => void
  /** 重试发送失败的消息 */
  onRetry?: () => void
  /** 媒体（如图片）加载完成回调，用于滚动校正 */
  onMediaLoad?: () => void
  /** 前端打字机补帧完成回调（仅实时生成消息触发） */
  onTypewriterDone?: (messageId: string) => void
  /** 点击“打开网页”工具条时在侧边栏打开对应链接 */
  onOpenToolLink?: (tool: ToolRecord) => void
}

/**
 * 单条消息气泡：头像 + 内容气泡 + 思考过程（可折叠）+ 操作区（重新生成/版本切换/编辑/重试/token）。
 */
/**
 * 实时耗时显示（独立组件）。
 *
 * 计时器每 100ms setState 一次。若把这个 state 放在 MessageBubble 内，
 * 流式期间每秒会触发 10 次整条气泡重渲染（含 Markdown 重新解析）；
 * 消息一多就会把主线程占满，表现为窗口「未响应」。
 * 这里把高频更新隔离到最小的叶子组件，重渲染范围仅限这一行文字。
 */
const ElapsedTime = memo(function ElapsedTime({
  streaming,
  timestamp,
  pointsConsumed,
  remainingPoints,
}: {
  streaming?: boolean
  timestamp?: number
  pointsConsumed?: number
  remainingPoints?: number
}) {
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)
  const startRef = useRef(0)

  useEffect(() => {
    if (streaming) {
      if (!startRef.current) startRef.current = timestamp || Date.now()
      const tick = () => setElapsedMs(Date.now() - startRef.current)
      tick()
      const timer = setInterval(tick, 100)
      return () => clearInterval(timer)
    }
    // 流式结束：定格最终耗时（仅一次，避免后续重渲染持续累加）
    if (startRef.current) {
      setElapsedMs(Date.now() - startRef.current)
      startRef.current = 0
    }
  }, [streaming, timestamp])

  if (elapsedMs === null && typeof pointsConsumed !== 'number' && typeof remainingPoints !== 'number') {
    return null
  }

  return (
    <div className="flex items-center gap-2">
      {elapsedMs !== null && (
        <span className="flex items-center gap-1 text-[10px] text-(--color-text-secondary)">
          <Timer className="size-3" />
          耗时 {formatElapsed(elapsedMs)}
        </span>
      )}
      {(typeof pointsConsumed === 'number' || typeof remainingPoints === 'number') && (
        <span className="text-[10px] tabular-nums opacity-70">
          {typeof pointsConsumed === 'number' ? `消耗 ${pointsConsumed} 积分` : ''}
          {typeof remainingPoints === 'number'
            ? `${typeof pointsConsumed === 'number' ? ' · ' : ''}剩余 ${remainingPoints} 积分`
            : ''}
        </span>
      )}
    </div>
  )
})

/**
 * 工具调用状态条：展示本轮 AI 正在执行/已完成的工具（联网搜索、读网页、写文件等）。
 * running 显示脉冲圆点，done 显示对勾；标签来自 agent-tools.describeToolCall 的中文说明。
 */
function getToolCategory(tool: ToolRecord): string {
  const label = tool.label || tool.name
  if (label.startsWith('搜索') || tool.name === 'browser_search' || tool.name === 'web_search') return '搜索'
  if (label.startsWith('阅读') || tool.name === 'browser_read' || tool.name === 'web_fetch') return '阅读'
  if (label.startsWith('打开') || tool.name === 'open_webpage') return '打开'
  if (label.startsWith('执行') || tool.name === 'browser_eval' || tool.name === 'terminal_exec') return '脚本'
  if (label.startsWith('分析页面')) return '分析'
  if (label.startsWith('点击')) return '点击'
  if (label.startsWith('输入')) return '输入'
  if (label.startsWith('调用摄像头') || tool.name === 'camera_look') return '摄像头'
  if (label.startsWith('写入')) return '写入'
  if (label.startsWith('读取')) return '读取'
  return '其他'
}

function isInterruptedTool(tool: ToolRecord): boolean {
  if (!tool.result) return false
  try {
    const result = JSON.parse(tool.result) as { interrupted?: unknown }
    return result.interrupted === true
  } catch {
    return false
  }
}

/**
 * 被中断的两种含义不一样：
 * - superseded：你发了新消息，这一条没等到结果，但操作可能已经生效
 * - 其它（页面重载 / 流断开）：执行确实中断了
 */
function interruptedKind(tool: ToolRecord): 'superseded' | 'aborted' | null {
  if (!tool.result) return null
  try {
    const result = JSON.parse(tool.result) as { interrupted?: unknown; reason?: unknown }
    if (result.interrupted !== true) return null
    return result.reason === 'superseded' ? 'superseded' : 'aborted'
  } catch {
    return null
  }
}

/**
 * 工具的真实状态：以结果为准，status 只是兜底。
 *
 * 实时流里 status 可能被上一轮的"中断"标记污染（表现为 ✗），
 * 而结果 JSON 里明明写着 ok:true——刷新后读服务端结果就正常了。
 * 这里统一用结果判定，避免"实时红叉、刷新变绿"。
 */
function effectiveToolStatus(tool: ToolRecord): 'running' | 'error' | 'done' {
  // A stale `running` flag must not outrank an actual result. This happens when
  // an interaction tool pauses the loop after earlier tools in the same round
  // have already completed; otherwise those completed tools spin forever.
  if (tool.result) {
    try {
      const parsed = JSON.parse(tool.result) as {
        ok?: unknown
        interrupted?: unknown
      }
      if (parsed?.interrupted === true) return 'error'
      if (parsed?.ok === true) return 'done'
      if (parsed?.ok === false) return 'error'
    } catch {
      /* 非 JSON 结果按完成处理 */
    }
    return 'done'
  }
  return tool.status === 'running'
    ? 'running'
    : tool.status === 'error'
      ? 'error'
      : 'done'
}

function summarizeTools(tools: ToolRecord[]): string {
  const counts = new Map<string, number>()
  tools.forEach((tool) => {
    const category = getToolCategory(tool)
    counts.set(category, (counts.get(category) ?? 0) + 1)
  })
  return Array.from(counts, ([category, count]) => `${category} ${count}`).join(' · ')
}

export const ToolChips = memo(function ToolChips({
  tools,
  onOpenToolLink,
}: {
  tools?: ToolRecord[]
  onOpenToolLink?: (tool: ToolRecord) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [openToolId, setOpenToolId] = useState<string | null>(null)
  const items = (tools ?? []).filter((tool) => !isInteractionTool(tool.name))
  if (!items.length) return null

  const hasRunning = items.some((tool) => effectiveToolStatus(tool) === 'running')
  const hasError = items.some((tool) => effectiveToolStatus(tool) === 'error')
  // 工具记录始终默认收起：执行中由输入框上方的 LiveToolTrace 显示当前动作，
  // 想看每一步参数/结果再手动展开，避免一跑工具就刷出一长串记录。
  const showDetails = expanded
  const summaryIcon = hasRunning ? (
    <Loader2 className="size-3 shrink-0 animate-spin text-(--color-accent)" />
  ) : hasError ? (
    <X className="size-3 shrink-0 text-red-500" />
  ) : (
    <Check className="size-3 shrink-0 text-(--color-accent)" />
  )

  const renderTool = (tool: ToolRecord) => {
    const clickable = tool.name === 'open_webpage' && !!onOpenToolLink
    const rowClass =
      'flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] text-(--color-text-secondary)'
    const interrupted = interruptedKind(tool)
    const detailOpen = openToolId === tool.id
    const hasDetail = Boolean(tool.args && tool.args !== '{}') || Boolean(tool.result)
    const title =
      interrupted === 'superseded'
        ? '你开始了新一轮对话，这一条没等到结果；操作可能已经生效'
        : interrupted === 'aborted'
          ? '页面重载或对话结束后，工具执行已中断'
          : clickable
            ? '点击在侧边栏打开'
            : tool.label || tool.name
    const content = (
      <>
        {effectiveToolStatus(tool) === 'running' ? (
          <Loader2 className="size-3 shrink-0 animate-spin text-(--color-accent)" />
        ) : effectiveToolStatus(tool) === 'error' ? (
          <X
            className={`size-3 shrink-0 ${
              interrupted === 'superseded' ? 'text-amber-500' : 'text-red-500'
            }`}
          />
        ) : (
          <Check className="size-3 shrink-0 text-(--color-accent)" />
        )}
        {clickable ? (
          <ExternalLink className="size-3 shrink-0 opacity-70" />
        ) : (
          <Wrench className="size-3 shrink-0 opacity-60" />
        )}
        <span className="min-w-0 flex-1 truncate text-left">
          {tool.label || tool.name}
          {interrupted === 'superseded' && (
            <span className="ml-1 text-amber-600">（已取消）</span>
          )}
          {interrupted === 'aborted' && (
            <span className="ml-1 text-red-500">（已中断）</span>
          )}
        </span>
      </>
    )

    if (clickable) {
      return (
        <button
          key={tool.id}
          type="button"
          title={title}
          onClick={() => onOpenToolLink?.(tool)}
          className={`${rowClass} cursor-pointer transition-colors hover:bg-(--color-bg-secondary) hover:text-(--color-text-primary)`}
        >
          {content}
        </button>
      )
    }

    return (
      <div key={tool.id}>
        <button
          type="button"
          title={hasDetail ? (detailOpen ? '收起详情' : '展开详情：参数与结果') : title}
          onClick={() => {
            if (!hasDetail) return
            setOpenToolId(detailOpen ? null : tool.id)
          }}
          className={`${rowClass} ${
            hasDetail
              ? 'cursor-pointer transition-colors hover:bg-(--color-bg-secondary) hover:text-(--color-text-primary)'
              : 'cursor-default'
          }`}
        >
          {content}
          {hasDetail ? (
            <ChevronRight
              className={`size-3 shrink-0 opacity-60 transition-transform ${detailOpen ? 'rotate-90' : ''}`}
            />
          ) : null}
        </button>
        {detailOpen ? <ToolDetail tool={tool} /> : null}
      </div>
    )
  }

  return (
    <div className="mb-1.5 flex w-full flex-col items-start gap-1">
      <button
        type="button"
        aria-expanded={showDetails}
        title={showDetails ? '收起工具执行记录' : '展开工具执行记录'}
        onClick={() => setExpanded((value) => !value)}
        className="inline-flex max-w-full cursor-pointer select-none items-center gap-1.5 rounded-full border border-(--dlg-border) bg-(--dlg-surface)/70 px-2.5 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/45 hover:text-(--dlg-text)"
      >
        <ChevronDown
          className={`size-3 shrink-0 transition-transform ${showDetails ? '' : '-rotate-90'}`}
        />
        {summaryIcon}
        <span className="shrink-0 font-medium text-(--dlg-text)">
          工具执行记录 {items.length} 项
        </span>
        <span className="truncate opacity-80">{summarizeTools(items)}</span>
      </button>
      {showDetails && (
        <div className="mt-1 flex w-full max-h-60 flex-col gap-0.5 overflow-y-auto rounded-xl border border-(--dlg-border) bg-(--dlg-surface)/45 px-2 py-1.5">
          {items.map(renderTool)}
        </div>
      )}
    </div>
  )
})

/**
 * Markdown 正文里的图片：统一走 attachUrl（相对路径 → 附件服务），
 * 点击放大。角色自拍/生成图就是靠它"塞进"气泡的。
 */
function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const [open, setOpen] = useState(false)
  const url = attachUrl(String(src ?? ''))
  if (!url) return null

  return (
    <>
      <span className="group relative my-2 inline-block max-w-full">
        <img
          src={url}
          alt={alt ?? ''}
          loading="lazy"
          onClick={() => setOpen(true)}
          className="max-h-80 w-auto max-w-full cursor-zoom-in rounded-xl object-contain"
        />
        <button
          type="button"
          title="下载图片"
          onClick={(event) => {
            event.stopPropagation()
            void downloadImage(String(src ?? ''), imageFileName(url))
          }}
          className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/70 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Download className="size-3.5" />
        </button>
      </span>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setOpen(false)}
        >
          <img
            src={url}
            alt={alt ?? ''}
            className="max-h-full max-w-full rounded-lg object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </>
  )
}

/**
 * Markdown 渲染组件映射。
 *
 * 必须是模块级常量：若在组件内联定义，每次渲染都会生成新对象引用，
 * 导致 ReactMarkdown 无法复用子树，整段正文被重新解析与重建。
 */
const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="mb-2 last:mb-0 whitespace-pre-wrap">{children}</p>,
    img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} />,
    ul: ({ children }) => <ul className="mb-2 ml-4 list-disc space-y-1">{children}</ul>,
    ol: ({ children }) => <ol className="mb-2 ml-4 list-decimal space-y-1">{children}</ol>,
    li: ({ children }) => <li>{children}</li>,
    h1: ({ children }) => <h1 className="mb-2 text-base font-medium">{children}</h1>,
    h2: ({ children }) => <h2 className="mb-2 text-sm font-medium">{children}</h2>,
    h3: ({ children }) => <h3 className="mb-1 text-sm font-medium">{children}</h3>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    code: ({ children, className }) => <code className={className}>{children}</code>,
    pre: ({ children }) => <pre>{children}</pre>,
    blockquote: ({ children }) => (
      <blockquote className="mb-2 border-l-2 border-(--color-border) pl-3 italic opacity-80">
        {children}
      </blockquote>
    ),
    table: ({ children }) => (
      <table className="mb-2 w-full border-collapse text-[13px]">{children}</table>
    ),
    th: ({ children }) => (
      <th className="border border-(--color-border) px-2 py-1 font-medium bg-(--color-border)/30">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="border border-(--color-border) px-2 py-1">{children}</td>
    ),
    a: ({ children, href }) => (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-(--color-accent) underline">
        {children}
      </a>
    ),
}

export default memo(function MessageBubble({
  message: sourceMessage,
  agentId,
  avatarText,
  avatarUrl,
  userAvatar,
  userName,
  expandedReasoning,
  onToggleReasoning,
  onRegenerate,
  onVersionChange,
  onEditMessage,
  onRetry,
  onMediaLoad,
  onTypewriterDone,
  onOpenToolLink,
}: MessageBubbleProps) {
  // 旧数据里的工具日志回声只保留真实答复；没有答复就按空消息处理。
  const m = {
    ...sourceMessage,
    content: extractToolHistoryReply(sourceMessage.content),
  }
  const isUser = m.role === 'user'
  const interactionSnapshot = useInteractionSnapshot()
  const speakerLabel = m.speakerName?.trim() || ''
  const resolvedAvatarUrl = speakerLabel ? undefined : avatarUrl
  // 去重：同一轮的工具记录会被后端在后续消息里重复带上，且重试后 tool_call_id 会变，
  // 只按 id 去重仍会渲染多张相同卡片。这里按「工具名 + 参数」归并并保留最新一条。
  const toolList = (() => {
    const byKey = new Map<string, ToolRecord>()
    for (const tool of m.tools ?? []) {
      byKey.set(`${tool.name}\u0000${tool.args}`, tool)
    }
    return Array.from(byKey.values())
  })()
  const chipTools = toolList.filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !interactionSnapshot.pending[tool.id] &&
      !interactionSnapshot.resolved[tool.id],
  )
  const interactionTools = toolList.filter(
    (tool) =>
      isInteractionTool(tool.name) ||
      Boolean(interactionSnapshot.pending[tool.id]) ||
      Boolean(interactionSnapshot.resolved[tool.id]),
  )
  // 前端打字机补帧：后端整段返回时逐字显示；真正流式输出时不重复延迟。
  const [visibleChars, setVisibleChars] = useState(m.typewriter ? 0 : m.content.length)
  const sawStreamingContentRef = useRef(false)

  useEffect(() => {
    if (m.typewriter && !m.content) {
      sawStreamingContentRef.current = false
    }
    if (m.streaming) {
      if (m.content) sawStreamingContentRef.current = true
      return
    }
    if (!m.typewriter || sawStreamingContentRef.current) {
      setVisibleChars(m.content.length)
      return
    }

    setVisibleChars(0)
    const step = Math.max(1, Math.ceil(m.content.length / 120))
    const timer = setInterval(() => {
      setVisibleChars((n) => Math.min(m.content.length, n + step))
    }, 30)
    return () => clearInterval(timer)
  }, [m.streaming, m.content, m.typewriter])

  const isRevealing =
    !m.streaming && !!m.typewriter && !sawStreamingContentRef.current && visibleChars < m.content.length
  const displayContent = isRevealing ? m.content.slice(0, visibleChars) : m.content
  // 流式 / 打字机过程中同样走 Markdown，收尾时不会从纯文本跳成富文本样式
  const stableDisplayContent = stabilizeStreamingMarkdown(
    normalizeStandaloneImageMarkdown(displayContent),
    !!m.streaming || isRevealing,
  )
  const renderedContent = useStreamingText(
    stableDisplayContent,
    !!m.streaming || isRevealing,
  )
  const contentSegments = isUser
    ? [displayContent]
    : splitDialogueReplySegments(stableDisplayContent || '')

  useEffect(() => {
    if (!isRevealing && m.typewriter && !m.streaming && !sawStreamingContentRef.current) {
      onTypewriterDone?.(m.id)
    }
  }, [isRevealing, m.typewriter, m.streaming, m.id, onTypewriterDone])

  // 编辑态
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // 复制反馈
  const [copied, setCopied] = useState(false)
  // 图片放大预览
  const [previewOpen, setPreviewOpen] = useState(false)
  const previewUrl = m.imageUrl ? attachUrl(m.imageUrl) : ''
  const structuredImageReference = attachIdentity(m.imageUrl ?? '')
  const structuredImageAlreadyInline =
    structuredImageReference !== '' &&
    (
      m.content.includes(structuredImageReference) ||
      m.content.includes(
        structuredImageReference.replace(/^\/attach\//i, 'attach/'),
      )
    )


  // Esc 关闭预览
  useEffect(() => {
    if (!previewOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewOpen])

  if (m.role === 'narration') {
    return (
      <div className="flex w-full justify-center py-1">
        <div className="max-w-[75%] rounded-xl bg-(--color-bg-secondary)/60 px-5 py-3 text-center text-[13px] leading-relaxed tracking-wide text-(--color-text-secondary) whitespace-pre-wrap ring-1 ring-(--color-border)">
          {m.content}
        </div>
      </div>
    )
  }

  const handleCopy = async () => {
    const copiedOk = await copyText(m.content)
    if (!copiedOk) {
      message.error('复制失败，请手动选择文本复制')
      return
    }
    message.success('复制成功')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const startEdit = () => {
    setDraft(m.content)
    setEditing(true)
  }
  const cancelEdit = () => setEditing(false)
  const saveEdit = () => {
    setEditing(false)
    if (draft.trim() && draft.trim() !== m.content) {
      onEditMessage?.(m.id, draft.trim())
    }
  }

  // 版本显示：当前索引（默认指向最后一个版本）
  const versions = m.versions ?? []
  const currentIndex = m.currentVersionIndex ?? (versions.length > 0 ? versions.length - 1 : 0)
  const hasVersions = versions.length > 1

  // 纯成功工具调用的空助手消息不渲染，避免历史中堆出空白头像行。
  // 失败或中断仍要显示，否则页面会像什么都没发生一样吞掉一次操作。
  const hasVisibleToolFailure = toolList.some(
    (tool) => effectiveToolStatus(tool) === 'error',
  )
  const isEmptyToolMsg =
    !isUser &&
    !m.content &&
    !m.streaming &&
    !m.reasoning &&
    !m.imageUrl &&
    toolList.length > 0 &&
    interactionTools.length === 0 &&
    !hasVisibleToolFailure
  if (isEmptyToolMsg) return null

  return (
    <div className={`bubble-row flex w-full flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`grid w-full items-start gap-x-3 gap-y-1.5 ${
          isUser
            ? 'grid-cols-[minmax(0,1fr)_2rem]'
            : 'grid-cols-[2rem_minmax(0,1fr)]'
        }`}
      >
        {!isUser && speakerLabel && (
          <div className="col-start-2 row-start-1 text-[11px] font-medium text-(--color-text-secondary)">
            {speakerLabel}
          </div>
        )}
        {/* 头像 */}
        <div
          className={
            isUser
              ? 'col-start-2 row-start-1'
              : speakerLabel
                ? 'col-start-1 row-start-1'
                : 'col-start-1 row-start-2'
          }
        >
          {isUser && userAvatar ? (
            <img
              src={attachUrl(userAvatar)}
              alt=""
              className="h-8 w-8 max-w-none shrink-0 aspect-square rounded-full object-cover"
            />
          ) : !isUser && resolvedAvatarUrl ? (
            <img
              src={attachUrl(resolvedAvatarUrl)}
              alt=""
              className="h-8 w-8 max-w-none shrink-0 aspect-square rounded-full object-cover"
            />
          ) : !isUser ? (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-bg-secondary) text-xs text-(--color-text-secondary)">
              {speakerLabel.slice(0, 1) || avatarText.slice(0, 1)}
            </div>
          ) : null}
        </div>

        <div className={`group flex max-w-[75%] flex-col gap-1 bubble relative
          ${isUser ? 'col-start-1 row-start-1' : 'col-start-2 row-start-2'}
          ${isUser ? 'items-end' : 'items-start'}`}>
          {!isUser && m.reasoning && (
            <ReasoningBlock
              messageId={m.id}
              reasoning={m.reasoning}
              streaming={m.streaming}
              expanded={m.streaming || expandedReasoning.has(m.id)}
              onToggle={onToggleReasoning}
            />
          )}
          {/* 接口返回的图片排在正文之前，与“先看图、再读说明”的回复格式一致 */}
          {m.imageUrl && !structuredImageAlreadyInline && (
            <img
              src={previewUrl}
              alt="AI 生成图片"
              className="w-full max-h-96 cursor-zoom-in rounded-xl object-contain"
              onClick={() => setPreviewOpen(true)}
              onLoad={onMediaLoad}
            />
          )}
          {/* 内容气泡：AI 消息用 Markdown 渲染，用户消息用纯文本 */}
          {(m.content || m.streaming) && (
            <div className="flex w-full flex-col gap-1.5">
              {contentSegments.map((segment, index) => (
                <div
                  key={`${m.id}-content-${index}`}
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${isUser
                    ? 'rounded-tr-md bg-(--color-accent-strong) text-(--color-accent-fg) whitespace-pre-wrap'
                    : `rounded-tl-md border border-(--color-border) bg-(--dlg-bubble-assistant-bg) text-(--color-text-primary) markdown-body ${
                      m.streaming || isRevealing ? 'is-streaming' : ''
                    }`
                    }`}
                >
                  {isUser ? (
                    <>
                      {segment || ''}
                      {m.streaming && (
                        <span className="ml-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 animate-pulse bg-current" />
                      )}
                    </>
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={SAFE_REHYPE_PLUGINS}
                      components={MARKDOWN_COMPONENTS}
                    >
                      {normalizeMarkdownSource(
                        contentSegments.length > 1 ? segment : (renderedContent || ''),
                      )}
                    </ReactMarkdown>
                  )}
                </div>
              ))}
            </div>
          )}
          {/* 同一轮先显示回复，再显示该回复触发的工具调用。 */}
          {!isUser && chipTools.length > 0 && (
            <ToolChips tools={chipTools} onOpenToolLink={onOpenToolLink} />
          )}
          {/* 交互卡片排在正文之后：先读完说明，再让用户确认或选择 */}
          {!isUser && interactionTools.length > 0 && (
            <div className="flex w-full flex-col gap-2">
              {interactionTools.map((tool) => (
                <InteractionCard key={tool.id} tool={tool} />
              ))}
            </div>
          )}

          {/* 实时耗时：独立组件承载 100ms 高频更新，避免整条气泡重渲染 */}
          {!isUser && (
            <ElapsedTime
              streaming={m.streaming}
              timestamp={m.timestamp}
              pointsConsumed={m.pointsConsumed}
              remainingPoints={m.remainingPoints}
            />
          )}

          {/* 编辑态（用户消息） */}
          {isUser && editing && (
            <div className="flex w-full max-w-full flex-col items-end gap-1.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                autoFocus
                rows={Math.min(6, Math.max(2, draft.split('\n').length))}
                className="w-full resize-y rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) outline-none focus:border-(--color-accent)"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelEdit}
                  title="取消"
                  className="flex size-6 items-center justify-center rounded-full text-(--color-text-secondary) hover:bg-(--color-border)"
                >
                  <X className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  title="保存并重新生成"
                  className="flex size-6 items-center justify-center rounded-full bg-(--color-accent) text-white hover:opacity-90"
                >
                  <Check className="size-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* 操作区：重新生成 / 版本切换 / 编辑 / 重试 / token */}
          <div
            className={`flex items-center gap-1 text-(--color-text-secondary) operatingSpace opacity-0 transition-opacity duration-200 focus-within:opacity-100
            ${isUser ? 'flex-row-reverse' : ''}`}
          >
            {/* 复制 */}
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? '已复制' : '复制'}
              className="flex size-5 items-center justify-center rounded hover:text-(--color-accent) cursor-pointer"
            >
              {copied ? <Check className="size-3 text-(--color-accent)" /> : <Copy className="size-3" />}
            </button>

            {/* 编辑用户消息 */}
            {isUser && onEditMessage && (
              <button
                type="button"
                onClick={startEdit}
                title="编辑并重新生成"
                className="flex size-5 items-center justify-center rounded hover:bg-(--color-border) hover:text-(--color-accent)"
              >
                <Pencil className="size-3" />
              </button>
            )}

            {/* 重新生成 */}
            {!isUser && onRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(m.id)}
                title="重新生成"
                className="flex size-5 items-center justify-center rounded hover:text-(--color-accent) cursor-pointer"
              >
                <RotateCcw className="size-3" />
              </button>
            )}

            {/* 版本切换 */}
            {!isUser && hasVersions && onVersionChange && (
              <span className="flex items-center gap-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => onVersionChange(m.id, 'prev')}
                  disabled={currentIndex <= 0}
                  title="上一个版本"
                  className="flex size-4 items-center justify-center rounded hover:bg-(--color-border) disabled:opacity-30"
                >
                  <ChevronLeft className="size-3" />
                </button>
                <span className="tabular-nums">
                  {currentIndex + 1}/{versions.length}
                </span>
                <button
                  type="button"
                  onClick={() => onVersionChange(m.id, 'next')}
                  disabled={currentIndex >= versions.length - 1}
                  title="下一个版本"
                  className="flex size-4 items-center justify-center rounded hover:bg-(--color-border) disabled:opacity-30"
                >
                  <ChevronRight className="size-3" />
                </button>
              </span>
            )}



            {/* 已存储记忆 */}
            {!isUser && m.hasMemory && (
              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                已存储记忆
              </span>
            )}

            {/* 重试 */}
            {!isUser && m.retryable && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                title="重试发送"
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-red-500 hover:bg-red-500/10"
              >
                <RotateCcw className="size-3" />
                重试
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 图片放大预览 */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setPreviewOpen(false)}
        >
          <img
            src={previewUrl}
            alt="AI 生成图片预览"
            className="max-h-full max-w-full rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setPreviewOpen(false)}
            title="关闭"
            className="absolute right-4 top-4 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
          >
            <X className="size-5" />
          </button>
        </div>
      )}
    </div>
  )
}, (prev, next) => {
  /**
   * 自定义比较：只有本条消息真正相关的数据变化时才重渲染。
   *
   * 关键点是 expandedReasoning 这个 Set —— 父组件每次 toggle 都会 new Set(...)，
   * 引用必变。默认浅比较会因此让**所有**气泡一起重渲染，
   * 每条都重新解析 Markdown；消息一多主线程就被占满、窗口未响应。
   * 这里只比较「当前这条消息的展开状态」，与其他消息的展开无关。
   */
  const a = prev.message
  const b = next.message
  if (a === b) {
    // 消息对象未变：仅当本条的思考展开状态或身份类 props 变化时才更新
    return (
      prev.expandedReasoning.has(a.id) === next.expandedReasoning.has(b.id) &&
      prev.avatarUrl === next.avatarUrl &&
      prev.userAvatar === next.userAvatar &&
      prev.userName === next.userName &&
      prev.avatarText === next.avatarText &&
      prev.agentId === next.agentId &&
      a.speakerName === b.speakerName
    )
  }

  return (
    a.id === b.id &&
    a.role === b.role &&
    a.speakerName === b.speakerName &&
    a.content === b.content &&
    a.reasoning === b.reasoning &&
    a.streaming === b.streaming &&
    a.typewriter === b.typewriter &&
    a.imageUrl === b.imageUrl &&
    a.retryable === b.retryable &&
    a.totalTokens === b.totalTokens &&
    a.pointsConsumed === b.pointsConsumed &&
    a.remainingPoints === b.remainingPoints &&
    a.currentVersionIndex === b.currentVersionIndex &&
    (a.versions?.length ?? 0) === (b.versions?.length ?? 0) &&
    // 工具状态变化也要触发重渲染：running → done 时长度不变，需比较状态签名
    (a.tools?.map((t) => t.id + ':' + t.status).join(',') ?? '') ===
      (b.tools?.map((t) => t.id + ':' + t.status).join(',') ?? '') &&
    prev.expandedReasoning.has(a.id) === next.expandedReasoning.has(b.id) &&
    prev.avatarUrl === next.avatarUrl &&
    prev.userAvatar === next.userAvatar &&
    prev.userName === next.userName &&
    prev.avatarText === next.avatarText &&
    prev.agentId === next.agentId
  )
})
