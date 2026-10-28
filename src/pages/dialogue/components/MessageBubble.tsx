import { memo, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  Music2,
  Pencil,
  RotateCcw,
  Timer,
  Volume2,
  Wrench,
  X,
} from 'lucide-react'
import type { MessageView } from '../types'
import type { ToolRecord } from '../types'
import ReasoningBlock from './ReasoningBlock'
import { message } from '@/components/ui/message'
import { attachUrl } from '@/utils/attach'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { normalizeMarkdownSource, SAFE_REHYPE_PLUGINS } from '@/utils/markdown'
import { useStreamingText } from '@/hooks/use-streaming-text'
import { formatTimeSeconds } from '../utils/format'
import { splitDialogueReplySegments } from '../utils/dialogue-data'
import InteractionCard from './InteractionCard'
import {
  isInteractionTool,
  useInteractionSnapshot,
} from '@/services/interaction-tools'
import "../style/index.scss"
import { playLocalVoice } from '@/services/local-voice'
import { useLocalVoiceConfig } from '@/hooks/use-local-voice'
import VoiceResponseBubble from './VoiceResponseBubble'

/** 格式化耗时：毫秒起步，超过 1 秒转秒 */
function formatElapsed(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  return `${(ms / 1000).toFixed(1)}s`
}


interface MessageBubbleProps {
  message: MessageView
  /** 当前 Agent，用于读取其独立本地语音配置 */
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

  const timeLabel = formatTimeSeconds(timestamp)

  if (elapsedMs === null && typeof pointsConsumed !== 'number' && typeof remainingPoints !== 'number' && !timeLabel) {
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
      {timeLabel && (
        <span className="text-[10px] tabular-nums opacity-70">时间{timeLabel}</span>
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
  if (label.startsWith('写入')) return '写入'
  if (label.startsWith('读取')) return '读取'
  return '其他'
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
  const items = (tools ?? []).filter((tool) => !isInteractionTool(tool.name))
  if (!items.length) return null

  const hasRunning = items.some((tool) => tool.status === 'running')
  const hasError = items.some((tool) => tool.status === 'error')
  const collapsible = items.length > 2
  const showDetails = expanded || !collapsible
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
    const statusIcon = tool.status === 'running' ? (
      <Loader2 className="size-3 shrink-0 animate-spin text-(--color-accent)" />
    ) : tool.status === 'error' ? (
      <X className="size-3 shrink-0 text-red-500" />
    ) : (
      <Check className="size-3 shrink-0 text-(--color-accent)" />
    )
    const content = (
      <>
        {statusIcon}
        {clickable ? (
          <ExternalLink className="size-3 shrink-0 opacity-70" />
        ) : (
          <Wrench className="size-3 shrink-0 opacity-60" />
        )}
        <span className="min-w-0 flex-1 truncate text-left">
          {tool.label || tool.name}
        </span>
      </>
    )

    if (clickable) {
      return (
        <button
          key={tool.id}
          type="button"
          title="点击在侧边栏打开"
          onClick={() => onOpenToolLink?.(tool)}
          className={`${rowClass} cursor-pointer transition-colors hover:bg-(--color-bg-secondary) hover:text-(--color-text-primary)`}
        >
          {content}
        </button>
      )
    }

    return (
      <div key={tool.id} className={rowClass}>
        {content}
      </div>
    )
  }

  return (
    <div className="mb-1.5 flex w-full flex-col items-start gap-1">
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          title={expanded ? '收起工具调用明细' : '展开工具调用明细'}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-2 py-1 text-[11px] text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
        >
          {summaryIcon}
          <span className="shrink-0 font-medium text-(--color-text-primary)">
            工具调用 {items.length} 项
          </span>
          <span className="truncate opacity-80">{summarizeTools(items)}</span>
          <ChevronDown
            className={`size-3 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      )}
      {showDetails && (
        <div className="flex w-full flex-col gap-0.5">
          {items.map(renderTool)}
        </div>
      )}
    </div>
  )
})

/**
 * Markdown 渲染组件映射。
 *
 * 必须是模块级常量：若在组件内联定义，每次渲染都会生成新对象引用，
 * 导致 ReactMarkdown 无法复用子树，整段正文被重新解析与重建。
 */
const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => <p className="mb-2 last:mb-0 whitespace-pre-wrap">{children}</p>,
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
  message: m,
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
  const isUser = m.role === 'user'
  const localVoiceConfig = useLocalVoiceConfig(agentId)
  const interactionSnapshot = useInteractionSnapshot()
  const speakerLabel = m.speakerName?.trim() || ''
  const resolvedAvatarUrl = speakerLabel ? undefined : avatarUrl
  const toolList = m.tools ?? []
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
  const renderedContent = useStreamingText(displayContent, !!m.streaming || isRevealing)
  const contentSegments = isUser
    ? [displayContent]
    : splitDialogueReplySegments(displayContent || '')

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
  const [voiceBusy, setVoiceBusy] = useState<'speech' | 'singing' | ''>('')
  // 图片放大预览
  const [previewOpen, setPreviewOpen] = useState(false)
  const previewUrl = m.imageUrl ? attachUrl(m.imageUrl) : ''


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
        <div className="max-w-[75%] rounded-xl bg-(--color-bg-secondary)/60 px-5 py-3 text-center text-[13px] italic leading-relaxed tracking-wide text-(--color-text-secondary) whitespace-pre-wrap ring-1 ring-(--color-border)">
          {m.content}
        </div>
      </div>
    )
  }

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(m.content)
    message.success('复制成功')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handlePlayVoice = async (mode: 'speech' | 'singing') => {
    if (!m.content.trim() || voiceBusy) return
    setVoiceBusy(mode)
    try {
      await playLocalVoice(m.content, mode, undefined, agentId)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '本地语音播放失败')
    } finally {
      setVoiceBusy('')
    }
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
  const voiceReplyActive =
    !isUser &&
    !m.streaming &&
    Boolean(m.voiceMode) &&
    localVoiceConfig.enabled &&
    localVoiceConfig.voiceBubble &&
    Boolean(
      m.voiceMode === 'singing'
        ? localVoiceConfig.singing.endpoint.trim()
        : localVoiceConfig.speech.endpoint.trim(),
    )

  // 纯工具调用的空助手消息（无正文/无图片）：不渲染，避免出现空白头像行
  const isEmptyToolMsg =
    !isUser &&
    !m.content &&
    !m.streaming &&
    !m.reasoning &&
    !m.imageUrl &&
    toolList.length > 0 &&
    interactionTools.length === 0
  if (isEmptyToolMsg) return null

  return (
    <div className={`bubble-row flex w-full flex-col gap-1.5 ${isUser ? 'items-end' : 'items-start'}`}>
      <div className={`flex w-full gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
        {/* 头像 */}
        {isUser && userAvatar ? (
          <img
            src={attachUrl(userAvatar)}
            alt=""
            className="size-8 shrink-0 rounded-full object-cover"
          />
        ) : !isUser && resolvedAvatarUrl ? (
          <img
            src={attachUrl(resolvedAvatarUrl)}
            alt=""
            className="size-8 shrink-0 rounded-full object-cover"
          />
        ) : !isUser ? (
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-(--color-bg-secondary) text-xs text-(--color-text-secondary)">
            {speakerLabel.slice(0, 1) || avatarText.slice(0, 1)}
          </div>
        ) : ""}

        <div className={`group flex max-w-[75%] flex-col gap-1 bubble relative
          ${isUser ? 'items-end' : 'items-start'}`}>
          {!isUser && speakerLabel && (
            <div className="px-1 text-[11px] font-medium text-(--color-text-secondary)">
              {speakerLabel}
            </div>
          )}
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
          {m.imageUrl && (
            <img
              src={previewUrl}
              alt="AI 生成图片"
              className="w-full max-h-96 cursor-zoom-in rounded-xl object-contain"
              onClick={() => setPreviewOpen(true)}
              onLoad={onMediaLoad}
            />
          )}
          {/* 内容气泡：AI 消息用 Markdown 渲染，用户消息用纯文本 */}
          {(m.content || m.streaming) && !voiceReplyActive && (
            <div className="flex w-full flex-col gap-1.5">
              {contentSegments.map((segment, index) => (
                <div
                  key={`${m.id}-content-${index}`}
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${isUser
                    ? 'rounded-tr-md bg-(--color-accent) text-white whitespace-pre-wrap'
                    : `rounded-tl-md border border-(--color-border) bg-(--color-bg-primary) text-(--color-text-primary) markdown-body ${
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
          {voiceReplyActive && (
            <VoiceResponseBubble
              text={m.content}
              mode={m.voiceMode}
              agentId={agentId}
              transcript={
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  rehypePlugins={SAFE_REHYPE_PLUGINS}
                  components={MARKDOWN_COMPONENTS}
                >
                  {normalizeMarkdownSource(m.content)}
                </ReactMarkdown>
              }
            />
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
            className={`flex items-center gap-1 text-(--color-text-secondary) operatingSpace opacity-0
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

            {!isUser && !voiceReplyActive && m.content.trim() && !m.streaming && (
              <button
                type="button"
                onClick={() => void handlePlayVoice('speech')}
                disabled={Boolean(voiceBusy)}
                title="用本地语音朗读"
                className="flex size-5 cursor-pointer items-center justify-center rounded hover:text-(--color-accent) disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Volume2 className="size-3" />
              </button>
            )}

            {!isUser && !voiceReplyActive && m.content.trim() && !m.streaming && (
              <button
                type="button"
                onClick={() => void handlePlayVoice('singing')}
                disabled={Boolean(voiceBusy)}
                title="交给本地歌声服务演唱"
                className="flex size-5 cursor-pointer items-center justify-center rounded hover:text-(--color-accent) disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Music2 className="size-3" />
              </button>
            )}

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
