import { memo, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ListChecks,
  Pencil,
  RotateCcw,
  Terminal,
  Timer,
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
import { markActionSpans } from '../utils/action-syntax'
import { splitDialogueReplySegments } from '../utils/dialogue-data'
import { extractToolHistoryReply } from '../utils/tool-history'
import InteractionCard from './InteractionCard'
import WebSearchSources from './WebSearchSources'
import ToolDetail from './ToolDetail'
import {
  isInteractionTool,
  useInteractionSnapshot,
} from '@/services/interaction-tools'
import "../style/index.scss"

/** 格式化耗时：毫秒起步，超过 1 秒转秒 */
function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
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
          {typeof pointsConsumed === 'number'
            ? `消耗 ${pointsConsumed.toFixed(2)} 积分`
            : ''}
          {typeof remainingPoints === 'number'
            ? `${typeof pointsConsumed === 'number' ? ' · ' : ''}剩余 ${remainingPoints.toFixed(2)} 积分`
            : ''}
        </span>
      )}
    </div>
  )
})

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
        need_city?: unknown
      }
      if (parsed?.interrupted === true) return 'error'
      if (parsed?.need_city === true) return 'done'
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

/**
 * 发送新消息会主动结束上一轮还在执行的工具。这不是工具故障，
 * 不应把整轮 superseded 记录当作错误展示给用户。
 */
export function isSupersededTool(tool: ToolRecord): boolean {
  const raw = tool.result ?? ''
  if (
    raw.includes('你开始了新一轮对话') ||
    raw.includes('工具执行被新的消息中断')
  ) {
    return true
  }
  try {
    const parsed = JSON.parse(raw) as {
      interrupted?: unknown
      reason?: unknown
    }
    return parsed?.reason === 'superseded'
  } catch {
    return false
  }
}

/** 只展示用户能理解的动作，过滤内部编排步骤并压缩参数。 */
export function isInternalTool(tool: ToolRecord): boolean {
  // 只有引擎自动路由的 select_capability 属于内部编排。
  // 查看可用能力 / 加载能力组是模型主动发起、用户关心的实际动作，
  // 要留在执行记录和等待区里，不再被当成内部步骤隐藏。
  return tool.name === 'select_capability'
}

/** 命令/脚本类工具的标签动作名：这些调用有实打实的命令行可以铺出来。 */
const COMMAND_ACTIONS: readonly string[] = [
  '执行命令',
  '运行脚本',
  '执行本机脚本',
  '执行服务器脚本',
]

function shortToolLabel(tool: ToolRecord): string {
  const label = tool.label || tool.name
  const separator = label.indexOf('：')
  if (separator < 0) return label
  const action = label.slice(0, separator)
  return [
    ...COMMAND_ACTIONS,
    '调用接口',
    '操作客户端界面',
    '读取关联',
  ].includes(action)
    ? action
    : label
}

/**
 * 「正在执行」那一行要显示的内容。
 *
 * 命令/脚本类工具铺出真实命令行（调用方用等宽字体加 `$` 前缀），其余工具铺它的
 * 动作文案。这里不做二次压缩：单行容器自己会截断，压成摘要反而丢掉了
 * 「到底跑了什么」这一条最该看的信息。
 */
export function describeRunningTool(
  tool: ToolRecord,
): { kind: 'command' | 'action'; text: string } {
  const raw = (tool.label || tool.name || '').trim()
  if (COMMAND_ACTIONS.includes(shortToolLabel(tool))) {
    const separator = raw.indexOf('：')
    const body = separator >= 0 ? raw.slice(separator + 1).trim() : ''
    return { kind: 'command', text: body || commandSummary(tool) }
  }
  return { kind: 'action', text: raw }
}

/** 历史记录里默认最多铺开几条，其余折进「展开其余 N 项」。 */
const COLLAPSED_GROUP_LIMIT = 8

/**
 * 命令/脚本类工具在列表里显示的一行摘要。
 *
 * 这类调用有一个共同点：`label` 是「执行命令：<整条命令行>」，短则几十字、
 * 长则上百字，直接放进一行会被截断成一段没有信息量的开头。这里把命令本身
 * 压成「可辨认的主干」——去掉引号、把多余空白折叠、只保留前半段，
 * 让用户一眼能分辨「这是在 grep」「这是在跑 php」「这是在写文件」。
 */
function commandSummary(tool: ToolRecord): string {
  const label = (tool.label || '').trim()
  const separator = label.indexOf('：')
  const body = separator >= 0 ? label.slice(separator + 1) : ''
  const source = body || tool.name
  const flattened = source.replace(/\s+/g, ' ').trim()

  /*
   * 长命令优先保留「动词 + 关键目标」，而不是从头截断。
   *
   * 典型形如 `powershell -NoProfile -Command "$p='H:\长路径…'; ..."`：
   * 从头截只会留下一串路径，看不出在干什么。这里先剥掉 powershell 的
   * 样板参数，再按动词判断意图，把结果压成一句人话；
   * 实在识别不了的，退回截断并保留命令首词。
   */
  const stripped = flattened
    .replace(/^(?:powershell|pwsh)(?:\.exe)?\s+/i, '')
    .replace(/-(?:NoProfile|NonInteractive|ExecutionPolicy\s+\w+)\s*/gi, '')
    .replace(/^(?:-Command|-c)\s+/i, '')
    .replace(/^["']|["']$/g, '')
    .trim()

  const pickPath = (value: string): string => {
    const matched =
      value.match(/[A-Za-z]:\\[^;'"|\n]+/) ?? value.match(/[\w./-]+\.\w{1,6}/)
    if (!matched) return ''
    const full = matched[0].trim()
    const base = full.split(/[\\/]/).pop() ?? full
    return base.length > 28 ? `${base.slice(0, 28)}…` : base
  }

  const target = pickPath(stripped)
  const intent =
    /findstr|select-string|grep/i.test(stripped)
      ? '检索'
      : /get-content|type\s|cat\s/i.test(stripped)
        ? '读取'
        : /set-content|out-file|>\s*["']?[A-Za-z]:/i.test(stripped)
          ? '写入'
          : /php\s+-v|php\s+artisan/i.test(stripped)
            ? '运行 PHP'
            : /composer|npm|pnpm|yarn/i.test(stripped)
              ? '依赖命令'
              : /git\s/i.test(stripped)
                ? 'Git 操作'
                : /\bdir\b|\bls\b|get-childitem/i.test(stripped)
                  ? '列目录'
                  : ''

  if (intent && target) return `${intent} ${target}`
  if (intent) return intent
  if (stripped.length <= 72) return stripped
  const head = stripped.split(/\s+/)[0] ?? ''
  return `${head} …`
}

export const ToolChips = memo(function ToolChips({
  tools,
  live = false,
  defaultExpanded = false,
  extraLines,
  inline = false,
}: {
  tools?: ToolRecord[]
  /** 当前这一轮是否仍在生成，用于运行态动画。 */
  live?: boolean
  /**
   * 首次挂载就展开明细。
   *
   * 已落库的消息里默认折叠成一行，避免历史消息太长；但「正在执行」的等待
   * 占位是临时状态，用户此刻就想知道到底跑了哪些操作，折叠等于没说。
   */
  defaultExpanded?: boolean
  /** 服务端塞进正文的工具日志行，与工具记录共用同一套折叠样式。 */
  extraLines?: string[]
  /** 与「思考过程」标签并排时，让按钮进同一行、展开内容自动换行。 */
  inline?: boolean
  onOpenToolLink?: (tool: ToolRecord) => void
}) {
  const [expanded, setExpanded] = useState(defaultExpanded || live)
  /*
   * 执行过程要「先展开、完成后折叠」：
   * 请求发出、工具在跑时（live=true）自动铺开，用户能盯着每一步；
   * 这一轮生成完（live 翻成 false）自动收起，长任务的几十条明细不再占满对话。
   *
   * 挂载时 live 已经是 true 的情况（正在执行的消息第一次渲染）由上面的
   * useState 初值覆盖；这里只处理挂载之后的 live 翻转。用 ref 记住上一次的
   * live，只在翻转那一刻改状态，不去覆盖用户在稳定态里的手动选择。
   */
  const prevLiveRef = useRef(live)
  useEffect(() => {
    if (prevLiveRef.current !== live) {
      prevLiveRef.current = live
      setExpanded(live)
    }
  }, [live])
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({})
  /*
   * 长任务会攒出几十个条目，一次全铺开会把整段对话压没。
   * 超过阈值时先只显示最近的若干条，其余折进「还有 N 项」——正在执行时
   * （live）不受影响，那时用户确实在盯着每一步。
   */
  const [showAllGroups, setShowAllGroups] = useState(false)
  const items = (tools ?? []).filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !isInternalTool(tool) &&
      !isSupersededTool(tool),
  )
  const lines = (extraLines ?? []).map((line) => line.trim()).filter(Boolean)

  if (!items.length && !lines.length) return null

  const groups: Array<{
    key: string
    label: string
    tools: ToolRecord[]
  }> = []
  /*
   * 分组口径：同一个工具、同一条命令才算一次。
   *
   * 之前只按中文动作标签分组，「执行命令」这四个字把所有 terminal_exec
   * 都并成一行「执行命令 ×20」。长任务里读一个文件能跑七八条命令，
   * 全挤成一行后用户完全看不出它在干什么，只剩一个数字。
   *
   * 现在命令类按「工具名 + 命令摘要」分组：重复执行同一条命令仍然合并，
   * 不同命令各自一行，一眼能扫出「grep」「php -v」「写文件」分别是什么。
   */
  for (const tool of items) {
    const action = shortToolLabel(tool)
    const isCommandLike = COMMAND_ACTIONS.includes(action)
    const label = isCommandLike ? commandSummary(tool) : action
    const key = isCommandLike ? `${tool.name}:${label}` : label
    const existing = groups.find((group) => group.key === key)
    if (existing) {
      existing.tools.push(tool)
    } else {
      groups.push({ key, label, tools: [tool] })
    }
  }

  /*
   * 折叠态只留一行摘要：先把工具按「它到底在干什么」归成几个大类，
   * 再拼成「执行 13 步 · 搜索 1 · 脚本 12」。以前按 label 里的动词计次，
   * 会出现「执行本机脚本（powershell）1 次，执行本机脚本（node）11 次」
   * 这种又长又碎的一行，扫一眼看不出重点。
   */
  const familyOf = (name: string): string => {
    if (name === 'web_search' || name === 'browser_search') return '搜索'
    if (
      name === 'web_fetch' ||
      name === 'open_webpage' ||
      name === 'browser_read' ||
      name === 'browser_snapshot' ||
      name === 'browser_eval' ||
      name === 'browser_click' ||
      name === 'browser_type'
    ) {
      return '网页'
    }
    if (
      name === 'desktop_read_file' ||
      name === 'desktop_parse_document' ||
      name === 'desktop_list_dir' ||
      name === 'desktop_list_roots' ||
      name === 'desktop_search_files' ||
      name === 'desktop_active_file'
    ) {
      return '文件'
    }
    if (name === 'desktop_write_file') return '写入'
    if (
      name === 'terminal_exec' ||
      name === 'run_script' ||
      name === 'run_server_script' ||
      name === 'run_as_admin' ||
      name === 'computer_use'
    ) {
      return '脚本'
    }
    if (name === 'desktop_peek' || name === 'camera_look') return '查看'
    if (name === 'generate_image' || name === 'generate_selfie') return '出图'
    return '工具'
  }
  const familyCounts: Array<{ family: string; count: number }> = []
  for (const tool of items) {
    const family = familyOf(tool.name)
    const hit = familyCounts.find((entry) => entry.family === family)
    if (hit) hit.count += 1
    else familyCounts.push({ family, count: 1 })
  }
  const totalSteps = items.length + lines.length
  const summaryText = `执行 ${totalSteps} 步`
  const summaryDetail = familyCounts
    .map((entry) => `${entry.family} ${entry.count}`)
    .join(' · ')

  return (
    <div
      className={
        inline
          ? 'contents'
          : 'mb-0.5 flex w-full flex-col items-start gap-0.5'
      }
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-busy={live}
        onClick={() => setExpanded((value) => !value)}
        className="inline-flex max-w-full select-none items-center gap-1.5 rounded-md py-[3px] pl-1.5 pr-1 text-[10.5px] leading-none text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover)/60 hover:text-(--dlg-text-muted)"
      >
        <ListChecks className="size-3 shrink-0 opacity-70" strokeWidth={1.9} aria-hidden="true" />
        <span className="shrink-0 tabular-nums">{summaryText}</span>
        {summaryDetail && (
          <span className="min-w-0 truncate opacity-70">{summaryDetail}</span>
        )}
        <ChevronRight
          className={`size-3 shrink-0 opacity-50 transition-transform ${
            expanded ? 'rotate-90' : ''
          }`}
        />
      </button>

      {expanded && (
        <ul className={`max-h-64 space-y-0.5 overflow-y-auto scrollbar-hide pl-1 ${inline ? 'w-full basis-full' : 'w-full max-w-[560px]'}`}>
          {(live || showAllGroups
            ? groups
            : groups.slice(0, COLLAPSED_GROUP_LIMIT)
          ).map((group) => {
            const detailOpen = expandedTools[group.key] === true
            /*
             * 一行里要能回答「用了哪个工具、成没成」：
             * 左侧圆点按状态上色，右侧补工具技术名。
             * 之前只有一句中文描述 + 一个灰点，展开前完全看不出调的是
             * generate_selfie 还是 web_search，也看不出成功还是失败。
             */
            const groupStatus = group.tools.some((tool) => tool.status === 'error')
              ? 'error'
              : group.tools.some((tool) => tool.status === 'running')
                ? 'running'
                : 'done'
            const statusDot =
              groupStatus === 'error'
                ? 'bg-red-500'
                : groupStatus === 'running'
                  ? 'animate-pulse bg-(--color-accent)'
                  : 'bg-emerald-500/70'
            const statusText =
              groupStatus === 'error' ? '失败' : groupStatus === 'running' ? '执行中' : '完成'
            /*
             * 命令类这一行已经承载了「在做什么」，右侧再塞工具技术名会被挤成
             * 一串省略号，反而更乱。这里把技术名挪进 title，正文让给命令摘要；
             * 非命令类（搜索、出图等）摘要本身很短，右侧技术名仍然有用。
             */
            const isCommandGroup = [
              '执行命令',
              '运行脚本',
              '执行本机脚本',
              '执行服务器脚本',
            ].includes(shortToolLabel(group.tools[0]))
            const toolNames = Array.from(
              new Set(group.tools.map((tool) => tool.name)),
            ).join(', ')
            return (
              <li key={group.key}>
                <button
                  type="button"
                  aria-expanded={detailOpen}
                  title={
                    isCommandGroup
                      ? `${group.label}\n（${toolNames} · ${statusText}）`
                      : `${toolNames}（${statusText}）`
                  }
                  onClick={() =>
                    setExpandedTools((current) => ({
                      ...current,
                      [group.key]: !detailOpen,
                    }))
                  }
                  /*
                   * 明细行与上方折叠头保持同一套字号/颜色（10.5px + faint）。
                   * 之前这里是 11px + muted，展开后每个工具名都比折叠头更沉、
                   * 更显眼，整块看着像两块不同层级的组件拼在一起。
                   */
                  className="flex w-full items-start gap-1.5 rounded-md px-1.5 py-[3px] text-left text-[10.5px] leading-[1.5] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text-muted)"
                >
                  {isCommandGroup ? (
                    /*
                     * 命令类单独给一个终端图标，贴近主流 Agent 里「Ran $…」那种
                     * 工具调用行：图标按状态上色，执行中轻微脉冲，一眼区分出
                     * 「这是在跑命令」而不是在搜索或读文件。
                     */
                    <Terminal
                      strokeWidth={2}
                      className={`mt-[2px] size-3 shrink-0 ${
                        groupStatus === 'error'
                          ? 'text-red-500'
                          : groupStatus === 'running'
                            ? 'animate-pulse text-(--color-accent) motion-reduce:animate-none'
                            : 'text-(--dlg-text-faint) opacity-70'
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <span className={`mt-[5px] size-1 shrink-0 rounded-full opacity-70 ${statusDot}`} />
                  )}
                  <span
                    className={`min-w-0 flex-1 ${
                      isCommandGroup
                        ? 'break-all [font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace]'
                        : 'truncate'
                    }`}
                  >
                    {isCommandGroup && (
                      <span className="mr-1 select-none text-(--dlg-text-faint) opacity-60">$</span>
                    )}
                    {group.label}
                    {group.tools.length > 1 && (
                      <span className="ml-1.5 text-[10px] tabular-nums opacity-50">
                        ×{group.tools.length}
                      </span>
                    )}
                  </span>
                  {!isCommandGroup && (
                    <span className="ml-1 mt-px max-w-[45%] shrink-0 truncate font-mono text-[10px] leading-[1.5] text-(--dlg-text-faint) opacity-70">
                      {group.tools[0].name}
                    </span>
                  )}
                </button>
                {detailOpen && (
                  <div className="space-y-1.5">
                    {group.tools.map((tool, index) => (
                      <ToolDetail
                        key={tool.id || `${tool.name}:${index}`}
                        tool={tool}
                      />
                    ))}
                  </div>
                )}
              </li>
            )
          })}
          {lines.map((line, index) => (
            <li
              key={`process-${index}-${line.slice(0, 12)}`}
              className="flex items-start gap-1.5 px-1.5 py-[3px] text-[10.5px] leading-[1.5] text-(--dlg-text-faint)"
            >
              <span className="mt-[5px] size-1 shrink-0 rounded-full bg-(--dlg-text-muted)/40" />
              <span className="min-w-0 flex-1 break-words">{line}</span>
            </li>
          ))}
          {!live && groups.length > COLLAPSED_GROUP_LIMIT && (
            <li>
              <button
                type="button"
                onClick={() => setShowAllGroups((value) => !value)}
                className="rounded-md px-1.5 py-1 text-[10.5px] text-(--dlg-text-muted) transition-colors hover:text-(--dlg-text)"
              >
                {showAllGroups
                  ? '只看最近几项'
                  : `展开其余 ${groups.length - COLLAPSED_GROUP_LIMIT} 项`}
              </button>
            </li>
          )}
        </ul>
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
      !(
        m.webSearch &&
        (tool.name === 'web_search' || tool.name === 'web_fetch')
      ) &&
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

        <div className={`group flex max-w-[75%] flex-col gap-0.5 bubble relative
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
          {!isUser && <WebSearchSources summary={m.webSearch} />}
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
                  className={`wrap-anywhere rounded-[18px] px-4 py-2.5 text-sm leading-relaxed ${isUser
                    ? 'rounded-tr-[6px] bg-(--dlg-bubble-user-bg) text-(--dlg-bubble-user-fg) shadow-[var(--dlg-bubble-user-shadow)] whitespace-pre-wrap'
                    : `rounded-tl-[6px] border border-(--dlg-bubble-assistant-border) bg-(--dlg-bubble-assistant-bg) text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)] markdown-body ${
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
                        markActionSpans(
                          contentSegments.length > 1
                            ? segment
                            : (renderedContent || ''),
                        ),
                      )}
                    </ReactMarkdown>
                  )}
                </div>
              ))}
            </div>
          )}
          {!isUser && chipTools.length > 0 && (
            <ToolChips
              tools={chipTools}
              live={m.streaming}
              onOpenToolLink={onOpenToolLink}
            />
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
