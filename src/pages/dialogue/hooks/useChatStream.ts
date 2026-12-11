import { useCallback, useEffect, useRef, useState } from 'react'
import {
  streamChat,
  streamRegenerate,
  streamEditMessage,
  parseSSEStream,
  type SSEPayload,
  type ToolResultPayload,
  type WebSearchSummary,
} from '@/services/api/client-chat'
import {
  executeAgentTool,
  hasAgentTools,
} from '@/services/agent-tools'
import { getDialogueToolDefs } from '@/services/dialogue-toolset'
import {
  appendSelfBuiltTools,
  buildRoutedTools,
  takeRoutedCapabilityKeys,
} from '@/services/capability-router'
import { sendMessageNotification } from '@/services/notification'
import { attachUrl } from '@/utils/attach'
import { urlToDataUrl } from '@/utils/image-reference'
import { getActiveConversationUuid } from '@/components/ProactivePollPump'
import { canSendPrivateImages } from '@/services/private-image-policy'
import { createStreamReducer } from '../utils/sse-reducer'
import { formatTime, nowTime, parseTime } from '../utils/format'
import { getClientRuntimeContext } from '@/services/client-context'
import { useModelCapabilities } from './useModelCapabilities'
import {
  buildChatUserModel,
  buildChatUserModels,
  conversationModelKey,
} from '@/stores/modelStore'
import { loadLocalMemoryContext } from '@/services/local-memory-context'
import { isObviousFastChat } from '@/services/fast-chat'
import type { ChatOptions, MessageView, MessageVersion } from '../types'
import type { RealtimeEvent } from '@/services/realtime'

/** 单条消息最大长度，与后端 config('services.ai.max_message_length') 对齐 */
const MAX_MESSAGE_LENGTH = 4000

/**
 * 流式对话 Hook：负责发送消息、消费 SSE 与中止控制。
 *
 * 对外暴露：
 * - messages / setMessages：消息列表（历史加载时注入，新建时清空）
 * - send(text, uuid?)：发送一轮对话（含分段回复）
 * - stop()：中止当前生成
 * - isReplying / error / setError
 * - conversationIdRef：当前会话 uuid（页面与历史加载共用）
 */

export interface UseChatStreamOptions {
  options: ChatOptions
  /** 会话列表刷新回调（新对话 / 更新 lastMessage 后调用） */
  onConversationsChanged?: () => void
  /** 一轮对话正常完成后的回调 */
  onSendComplete?: (
    userText: string,
    aiResponse: string,
    signals?: { toolRounds: number; toolNames: string[] },
  ) => void
  /** 用户手动选择的技能 ID（意图匹配时始终保留） */
  skillIds?: number[]
  /** 指定 Agent ID（不传取后端默认 Agent） */
  agentId?: number
  /** 角色名称（用于回复完成通知的标题展示） */
  agentName?: string
  /** 角色头像（URL，用于回复完成通知的图标，前端转 dataURL） */
  agentAvatar?: string
  /** 当前会话 uuid（直接传入，不依赖调用链透传） */
  conversationUuid?: string
  /** 当前 Agent 本地 SOUL.md；发送前实时读取，确保灵魂提炼后立即生效 */
  clientSoulRef?: { current: { content?: string } | null }
  /** SSE start 事件回传的角色信息（agent_name / agent_icon，用于新对话头像兜底） */
  onAgentInfo?: (info: { name: string; icon: string }) => void
}

export function useChatStream({
  options,
  onConversationsChanged,
  onSendComplete,
  skillIds,
  agentId,
  agentName,
  agentAvatar,
  conversationUuid,
  clientSoulRef,
  onAgentInfo,
}: UseChatStreamOptions) {
  /**
   * 当前角色模型的能力开关：关闭工具调用后不再构建/上报工具，
   * 关闭联网查询后剔除检索类工具。服务端 chat 里还会再收一次。
   */
  const capabilities = useModelCapabilities(agentId, conversationUuid)
  const capabilitiesRef = useRef(capabilities)
  capabilitiesRef.current = capabilities
  const [messages, setMessages] = useState<MessageView[]>([])
  const [isReplying, setIsReplying] = useState(false)
  const [error, setError] = useState('')

  const abortRef = useRef<AbortController | null>(null)
  const conversationIdRef = useRef(conversationUuid ?? '')
  /** 最新消息列表（供 regenerate / editMessage 读取，避免闭包过期） */
  const messagesRef = useRef<MessageView[]>([])
  messagesRef.current = messages
  /** 最近一次发送的文本（失败重试用） */
  const lastSentTextRef = useRef('')

  /** 接收后端落库后的正式消息事件，避免跨窗口/主动消息依赖轮询。 */
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<RealtimeEvent>).detail
      if (detail?.event !== 'message.created') return

      const data = detail.data as {
        conversation_id?: number | string
        message?: {
          content?: string
          created_at?: string
          id?: number | string
          role?: string
        }
      }
      const incomingConversationId = String(data.conversation_id ?? '')
      if (!incomingConversationId || incomingConversationId !== conversationIdRef.current) {
        return
      }

      const incoming = data.message
      if (!incoming?.id) return
      const incomingId = String(incoming.id)

      setMessages((previous) => {
        if (previous.some((item) => item.id === incomingId)) return previous
        return [
          ...previous,
          {
            id: incomingId,
            role: incoming.role === 'user' ? 'user' : 'assistant',
            content: String(incoming.content ?? ''),
            time: formatTime(incoming.created_at ?? ''),
            timestamp: parseTime(incoming.created_at ?? ''),
          },
        ]
      })
    }

    window.addEventListener('app-realtime-event', handler)
    return () => window.removeEventListener('app-realtime-event', handler)
  }, [])

  /** SSE 事件 → 消息状态 的纯函数 reducer（含 message_index 分段） */
  const onAgentInfoRef = useRef(onAgentInfo)
  onAgentInfoRef.current = onAgentInfo
  /** 角色名称 / 头像（供回复完成通知展示，随 props 实时更新） */
  const agentNameRef = useRef(agentName ?? '')
  const agentAvatarRef = useRef(agentAvatar ?? '')
  agentNameRef.current = agentName ?? ''
  agentAvatarRef.current = agentAvatar ?? ''
  const reducerRef = useRef(
    createStreamReducer({
      onConversationId: (id: string) => {
        conversationIdRef.current = id
      },
      onAgentInfo: (info) => onAgentInfoRef.current?.(info),
    }),
  )

  /**
   * 流式事件节流：SSE 高频事件（chunk / reasoning）先累积到 ref，
   * 每 30ms 批量写一次 state，避免「每个 token 触发一次全列表重渲染」。
   * 关键事件（error / 流结束 / 工具执行前）通过 flushPendingEvents 强制落盘。
   */
  const pendingEventsRef = useRef<Array<{ event: string; payload: SSEPayload }>>([])
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  /** 立即把累积的事件一次性写入 state（幂等：无事件时直接返回） */
  const flushPendingEvents = useCallback(() => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    const events = pendingEventsRef.current
    if (events.length === 0) return
    pendingEventsRef.current = []
    const reducer = reducerRef.current

    // 同一批次内合并连续 chunk / reasoning，避免每个 SSE 事件都全量跑一次 reducer。
    // 流式对话改用小步长下发后事件量明显增加，这里必须合并，否则 30ms 批次会反复
    // 遍历整份消息列表，消息一多就把渲染主线程占满。
    const merged: Array<{ event: string; payload: SSEPayload }> = []
    for (const e of events) {
      const prev = merged[merged.length - 1]
      if (
        e.event === 'chunk' &&
        prev?.event === 'chunk' &&
        prev.payload.message_index === e.payload.message_index
      ) {
        prev.payload = {
          ...prev.payload,
          content: String(prev.payload.content ?? '') + String(e.payload.content ?? ''),
        }
        continue
      }
      if (
        e.event === 'reasoning' &&
        prev?.event === 'reasoning' &&
        prev.payload.message_index === e.payload.message_index
      ) {
        prev.payload = {
          ...prev.payload,
          content: String(prev.payload.content ?? '') + String(e.payload.content ?? ''),
        }
        continue
      }
      merged.push({ event: e.event, payload: { ...e.payload } })
    }

    setMessages((prev) => merged.reduce((acc, e) => reducer.reduce(acc, e.event, e.payload), prev))
  }, [])

  /** 入队一个流式事件；队列为空时启动 30ms 批量落盘定时器 */
  const queueStreamEvent = useCallback(
    (event: string, payload: SSEPayload) => {
      pendingEventsRef.current.push({ event, payload })
      if (flushTimerRef.current) return
      flushTimerRef.current = setTimeout(flushPendingEvents, 30)
    },
    [flushPendingEvents],
  )

  /** done 事件必须立即落盘：先 flush 未节流的增量，再应用 done 结束流式状态。
   *  后端可能在发送 done 后不立即关闭 SSE 连接，若只靠流结束后的 flush，
   *  streaming 会一直为 true，导致耗时计时不停止、气泡一直显示生成中。 */
  const applyDoneImmediately = useCallback(
    (payload: SSEPayload) => {
      flushPendingEvents()
      const reducer = reducerRef.current
      setMessages((prev) => reducer.reduce(prev, 'done', payload))
    },
    [flushPendingEvents],
  )

  /** 组件卸载时中止未完成的请求，防止内存泄漏 */
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      abortRef.current = null
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current)
        flushTimerRef.current = null
      }
    }
  }, [])

  /** 注入历史消息（切换会话 / 新建会话时调用） */
  const setHistoryMessages = useCallback((list: MessageView[]) => {
    reducerRef.current.setStreamingId('')
    setMessages(list)
  }, [])

  /** 发起一轮后端对话（SSE 流式或非流式 JSON） */
  const runTurn = useCallback(
    async (opts: { message?: string; uuid?: string; toolResults?: ToolResultPayload[] }) => {
      const { streamMode, segmentedMode, skillAutoMatch, thinkingMode } = options
      // 后台关掉「支持输出思考」的模型一律按 disabled 发送：
      // 界面也不再提供开关，这里兜住旧版本/旧设置留下的 enabled。
      const effectiveThinkingMode =
        capabilitiesRef.current.reasoning === false ? 'disabled' : thinkingMode

      // 取消上一次未完成的请求，防止并发重复调用
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      // 工具续传：首轮为 opts.message；工具执行后置空并携带 toolResults 继续
      let pendingMessage = opts.message ?? ''
      let pendingToolResults = opts.toolResults
      /**
       * DeepSeek 等思考模型要求：触发 tool_calls 的 assistant 消息，
       * 在下一轮随 tool_results 回传时必须带上原始 reasoning_content。
       */
      let assistantReasoningContent = ''
      let sawErrorEvent = false
      let lastReply = ''
      /** 客户端上报完整可用工具目录，由后端插件路由裁剪给主模型。 */
      const agentToolDefsEnabled =
        hasAgentTools() && capabilitiesRef.current.functionCall !== false
      /** 后台关闭「联网查询」后，检索类工具一个都不上报 */
      const webSearchEnabled = capabilitiesRef.current.webSearch !== false
      /** 自主工具轮次：允许「搜索 → 读页 → 再搜」这类多步研究，不设轮次上限 */
      let toolRound = 0
      const usedToolNames = new Set<string>()
      let forceFinal = false
      let pendingToolImages: string[] = []
      const obviousFastChat = isObviousFastChat(String(opts.message ?? ''))

      try {
        console.log('chat uuid:', opts.uuid || conversationIdRef.current || conversationUuid || '(无)')

        // 工具循环：模型自主调用本地工具（联网研究 / 桌面文件）→ 前端执行 → 回传后端继续
        for (;;) {
          const shouldSendTools = agentToolDefsEnabled && !forceFinal
          // 工具路由与本地记忆上下文互不依赖，并发准备，避免首包前串行叠加。
          const [routedTools, clientMemoryContext] = await Promise.all([
            shouldSendTools
              ? buildRoutedTools(
                  conversationIdRef.current || opts.uuid || 'unknown',
                  getDialogueToolDefs(agentId, conversationIdRef.current, {
                    functionCallEnabled: agentToolDefsEnabled,
                    webSearchEnabled,
                  }),
                  pendingMessage,
                  toolRound > 0,
                ).then((defs) => appendSelfBuiltTools(defs))
              : Promise.resolve([]),
            toolRound === 0 && obviousFastChat
              ? Promise.resolve('')
              : loadLocalMemoryContext(pendingMessage),
          ])
          const routedToolDefs = routedTools
          /*
           * 本轮用哪个模型：选了自建模型就把 Key 一起带上（只存在本机）。
           * 群聊再加一份按成员的清单，服务端只取本轮发言人那一份。
           */
          const activeConversationKey = conversationModelKey(
            conversationIdRef.current || opts.uuid,
            agentId && agentId > 0 ? agentId : undefined,
          )
          const userModelPayload = await buildChatUserModel(
            activeConversationKey,
            agentId ?? 0,
          )
          const userModelsPayload = await buildChatUserModels(
            conversationIdRef.current || opts.uuid || '',
            agentId && agentId > 0 ? agentId : undefined,
          )
          const { stream, response } = await streamChat(
            {
              message: pendingMessage,
              userModel: userModelPayload,
              userModels: userModelsPayload.length > 0 ? userModelsPayload : undefined,
              conversationUuid: conversationIdRef.current || opts.uuid || undefined,
              stream: streamMode,
              splitReply: segmentedMode,
              skillAutoMatch,
              thinkingMode: effectiveThinkingMode,
              skillIds: skillIds && skillIds.length ? skillIds : undefined,
              // 预路由能力组显式回传，服务端无需从 tools 反推。
              prefetchedCapabilityKeys:
                toolRound === 0
                  ? takeRoutedCapabilityKeys(conversationIdRef.current || opts.uuid || 'unknown')
                  : undefined,
              // 技能实时查询值：把用户消息原文传给后端，由后端技能解析器提取卡号/单号等参数
              queryValue: pendingMessage,
              agentId: agentId && agentId > 0 ? agentId : undefined,
              tools: forceFinal ? undefined : routedToolDefs,
              useAgentTools: shouldSendTools ? true : undefined,
              toolResults: pendingToolResults,
              // 工具产生的画面一律不进 images（那张通道会落盘），
              // 只有用户显式允许时才作为本轮私有输入发送。
              privateImages: (() => {
                if (!canSendPrivateImages()) {
                  pendingToolImages.length = 0
                  return undefined
                }
                const next = pendingToolImages.splice(0, 4)
                return next.length ? next : undefined
              })(),
              assistantReasoningContent: assistantReasoningContent || undefined,
              clientContext: getClientRuntimeContext(
                undefined,
                false,
                conversationIdRef.current,
              ),
              clientSoul:
                clientSoulRef?.current?.content
                  ?.replace(/<!--[\s\S]*?-->/g, '')
                  .trim() || undefined,
              clientMemoryContext: clientMemoryContext || undefined,
            },
            controller.signal,
          )

          const reducer = reducerRef.current
          const pendingToolCalls: Array<{ tool_call_id: string; name: string; arguments: string }> = []
          let roundReasoning = ''
          let awaitingTools = false
          const dispatch = (event: string, payload: SSEPayload) => {
            if (event === 'error') {
              // 错误必须立即展示：先落盘尚未节流的增量，再标记错误并结束流式
              flushPendingEvents()
              // 后端错误事件（如 LLM 连接失败）：显示到当前气泡并标记可重试，
              // 避免静默结束导致用户只看到空白回复
              sawErrorEvent = true
              const msg =
                typeof payload?.message === 'string' && payload.message !== ''
                  ? payload.message
                  : '对话出错，请重试'
              setMessages((prev) => {
                const ended = reducer.endStreaming(prev)
                const sid = reducer.getStreamingId()
                return ended.map((m) =>
                  m.id === sid ? { ...m, content: m.content || msg, retryable: true } : m,
                )
              })
              setError(msg)
              return
            }
            if (event === 'done') {
              // done 立即结束流式状态，不等待 SSE 连接关闭
              applyDoneImmediately(payload)
              return
            }
            if (event === 'tool_call') {
              pendingToolCalls.push({
                tool_call_id: String(payload.tool_call_id ?? ''),
                name: String(payload.name ?? ''),
                arguments: String(payload.arguments ?? ''),
              })
            }
            if (event === 'awaiting_tools') {
              awaitingTools = true
            }
            if (event === 'reasoning' && typeof payload.content === 'string') {
              roundReasoning += payload.content
            }
            queueStreamEvent(event, payload)
          }

          // 非流式（stream=0）返回 JSON
          const contentType = response.headers.get('content-type') ?? ''
          if (!contentType.includes('text/event-stream')) {
            const json = (await response.json().catch(() => null)) as {
              status?: number
              info?: string
              data?: {
                conversation_id?: string
                reply?: string
                messages?: Array<{ content?: string }>
                points_consumed?: number
                remaining_points?: number
                web_search?: WebSearchSummary
              }
            } | null
            if (!json || json.status !== 200) {
              throw new Error(json?.info ?? '请求失败')
            }
            if (json.data?.conversation_id) {
              conversationIdRef.current = json.data.conversation_id
            }

            const msgs = json.data?.messages ?? []
            if (msgs.length > 1) {
              // 分段回复（非流式）：每条 message 对应一个气泡
              setMessages((prev) => {
                const ended = reducer.endStreaming(prev)
                const firstId = reducer.getStreamingId()
                const firstContent = msgs[0]?.content ?? ''
                const rest = msgs.slice(1).map((m, i) => ({
                  id: `a-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
                  role: 'assistant' as const,
                  content: m.content ?? '',
                  time: '',
                  timestamp: Date.now(),
                  messageIndex: i + 1,
                }))
                return [
                  ...ended.map((m) =>
                    m.id === firstId
                      ? {
                          ...m,
                          content: firstContent,
                          streaming: false,
                          messageIndex: 0,
                          ...(json.data?.web_search
                            ? { webSearch: json.data.web_search }
                            : {}),
                          ...(typeof json.data?.points_consumed === 'number'
                            ? { pointsConsumed: json.data.points_consumed }
                            : {}),
                          ...(typeof json.data?.remaining_points === 'number'
                            ? { remainingPoints: json.data.remaining_points }
                            : {}),
                        }
                      : m,
                  ),
                  ...rest,
                ]
              })
            } else {
              const reply = json.data?.reply ?? msgs.map((m) => m.content ?? '').join('')
              setMessages((prev) =>
                reducer.reduce(prev, 'done', {
                  ...(json.data?.conversation_id ? { conversation_id: json.data.conversation_id } : {}),
                  ...(typeof json.data?.points_consumed === 'number'
                    ? { points_consumed: json.data.points_consumed }
                    : {}),
                  ...(typeof json.data?.remaining_points === 'number'
                    ? { remaining_points: json.data.remaining_points }
                    : {}),
                  ...(json.data?.web_search
                    ? { web_search: json.data.web_search }
                    : {}),
                }),
              )
              // 非流式 reply 直接作为最终内容写入（分段未开启时）
              if (json.data?.reply !== undefined) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === reducer.getStreamingId()
                      ? { ...m, content: reply || m.content, streaming: false }
                      : m,
                  ),
                )
              }
            }
            onConversationsChanged?.()
            return
          } else {
            await parseSSEStream(stream, dispatch, () => { }, controller.signal)
          }

          // 流结束后先落盘节流中的增量，保证 endStreaming 读到完整消息状态
          flushPendingEvents()

          if (sawErrorEvent) break
          if (forceFinal && awaitingTools) break

          // 本地工具（联网研究 / 桌面文件）：前端执行后回传 tool_results，让模型继续下一步
          if (awaitingTools && pendingToolCalls.length > 0) {
            assistantReasoningContent = roundReasoning
            toolRound += 1
            for (const call of pendingToolCalls) usedToolNames.add(call.name)

            const results: ToolResultPayload[] = []
            for (const call of pendingToolCalls) {
              if (controller.signal.aborted) break

              const result = await executeAgentTool(call, {
                // 与 buildRoutedTools 用同一个会话标识：首轮会话 id 还没回填时
                // 用的是 opts.uuid，这里也要跟着回退，否则能力扩展缓存键对不上。
                conversationId: conversationIdRef.current || opts.uuid,
                agentId,
                agentName,
                agentAvatar: typeof agentAvatar === 'string' ? agentAvatar : undefined,
                signal: controller.signal,
                supportsInteraction: true,
              })
              results.push(result)
              for (const image of result.clientImages ?? []) {
                if (pendingToolImages.length >= 4) break
                pendingToolImages.push(image)
              }
              // 以 tool_result 事件更新消息里的工具状态为「已完成」
              queueStreamEvent('tool_result', {
                tool_call_id: result.tool_call_id,
                name: result.name,
                arguments: result.arguments,
                content: result.content,
              })
            }
            flushPendingEvents()
            if (controller.signal.aborted) break

            // 工具被「新消息」打断时，后端会返回 superseded；这说明上一轮
            // 命令已经作废，不能再让模型换一条命令继续试，否则会无限循环。
            const interruptedResult = results.some((result) => {
              try {
                const parsed = JSON.parse(result.content || '{}') as {
                  interrupted?: boolean
                  reason?: string
                }
                return parsed.interrupted === true || parsed.reason === 'superseded'
              } catch {
                return false
              }
            })
            if (interruptedResult) {
              forceFinal = true
              pendingToolResults = results.map((result) => ({
                ...result,
                content: JSON.stringify({
                  ok: false,
                  error: '工具执行被新的消息中断。请直接基于已有信息回答，不要继续调用工具。',
                }),
              }))
            } else {
              pendingToolResults = results
            }
            pendingMessage = ''
            continue
          }

          break
        }

        // 正常结束（done 事件或流关闭）：刷新会话列表
        // 收集最新回复内容（供通知摘要），StrictMode 下 reducer 回调可能双跑但赋值幂等
        setMessages((prev) => {
          const ended = reducerRef.current.endStreaming(prev)
          const last = [...ended].reverse().find((m) => m.role === 'assistant' && m.content)
          if (last) lastReply = last.content
          return ended
        })
        onConversationsChanged?.()
        // 后端错误事件：不写记忆、不发回复通知
        if (sawErrorEvent) return
        // 智能体记忆：整轮对话完成后记录用户消息 + AI 回复
        console.log('[Hermes] runTurn 完成, 即将调用 onSendComplete, userText:', lastSentTextRef.current?.slice(0, 30), 'reply:', lastReply?.slice(0, 30))
        onSendComplete?.(lastSentTextRef.current, lastReply, {
          toolRounds: toolRound,
          toolNames: [...usedToolNames],
        })
        // 回复完成提示：只要不在当前对话框（窗口失焦/最小化/看别的页面会话），有回复即系统提示
        const inCurrent =
          document.hasFocus() && conversationIdRef.current === getActiveConversationUuid()
        if (!inCurrent && lastReply) {
          // 角色头像转 dataURL（系统通知无法直接加载相对路径），失败则无头像
          let replyIcon: string | undefined
          const avatarUrl = agentAvatarRef.current ? attachUrl(agentAvatarRef.current) : ''
          if (avatarUrl) {
            try {
              replyIcon = await urlToDataUrl(avatarUrl)
            } catch {
              replyIcon = undefined
            }
          }
          void sendMessageNotification({
            title: agentNameRef.current || 'AI 回复',
            body: lastReply.slice(0, 80),
            source: '对话回复',
            icon: replyIcon,
            route: '/dialogue',
            conversationId: conversationIdRef.current,
            agentId: agentId && agentId > 0 ? agentId : undefined,
          })
        }
      } catch (err) {
        const reducer = reducerRef.current
        // 中止 / 出错前先落盘未节流的增量，避免流式内容丢失
        flushPendingEvents()
        if (err instanceof DOMException && err.name === 'AbortError') {
          setMessages((prev) => reducer.endStreaming(prev))
        } else {
          const msg = err instanceof Error ? err.message : String(err)
          setMessages((prev) => {
            const ended = reducer.endStreaming(prev)
            return ended.map((m) =>
              m.id === reducer.getStreamingId()
                ? { ...m, content: m.content || msg, retryable: true }
                : m,
            )
          })
          setError(msg)
        }
      } finally {
        // 兜底：无论流是正常结束还是异常退出，都结束所有流式气泡，
        // 避免 done 事件丢失 / 流未关闭时，光标与耗时计时一直停留
        flushPendingEvents()
        setMessages((prev) => reducerRef.current.endStreaming(prev))
        setIsReplying(false)
      }
    },
    [
      options,
      onConversationsChanged,
      onSendComplete,
      skillIds,
      agentId,
      conversationUuid,
      clientSoulRef,
      queueStreamEvent,
      flushPendingEvents,
      applyDoneImmediately,
    ],
  )

  /**
   * 只追加一条新的助手气泡并复用 runTurn（不追加用户消息）。
   *
   * 「重试」时失败气泡已被移除、用户消息仍在列表中，不能走 send()：
   * send 会再 push 一条用户消息，导致 UI 出现两条一模一样的用户气泡。
   */
  const startTurnWithoutUserBubble = useCallback(
    (text: string, opts: { uuid?: string } = {}) => {
      const content = text.trim()
      if (!content) return

      lastSentTextRef.current = content
      const aid = `a-${Date.now()}`
      const reducer = reducerRef.current
      reducer.setStreamingId(aid)

      setError('')
      setMessages((prev) => [
        ...prev,
        {
          id: aid,
          role: 'assistant',
          content: '',
          time: '',
          timestamp: Date.now(),
          streaming: true,
          typewriter: true,
          tools: [],
          messageIndex: 0,
        },
      ])
      setIsReplying(true)

      void runTurn({ message: content, uuid: opts.uuid || undefined })
    },
    [runTurn],
  )

  /** 发送消息：追加用户消息与首个助手气泡，随后发起对话 */
  const send = useCallback(
    (text: string, opts: { uuid?: string } = {}) => {
      const content = text.trim()
      if (!content || isReplying) return
      // 与后端 services.ai.max_message_length 保持一致：超长直接提示，不发请求。
      if (content.length > MAX_MESSAGE_LENGTH) {
        setError(`消息过长，最多 ${MAX_MESSAGE_LENGTH} 字（当前 ${content.length} 字）`)
        return
      }

      const uid = `u-${Date.now()}`
      setError('')
      setMessages((prev) => [
        ...prev,
        { id: uid, role: 'user', content, time: nowTime(), timestamp: Date.now() },
      ])
      startTurnWithoutUserBubble(content, opts)
    },
    [isReplying, startTurnWithoutUserBubble],
  )

  /** 中止当前生成 */
  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  /** 重新生成指定 assistant 消息（保留旧版本到 versions，流式替换） */
  const regenerate = useCallback(
    async (assistantMsgId: string) => {
      if (isReplying) return
      const msgs = messagesRef.current
      const idx = msgs.findIndex((m) => m.id === assistantMsgId)
      if (idx < 0) return
      const assistantMsg = msgs[idx]
      if (assistantMsg.role !== 'assistant' || !assistantMsg.content) return

      // 找父 user 消息（数字 id 用于请求）
      let parentNumId = 0
      for (let i = idx - 1; i >= 0; i--) {
        if (msgs[i].role === 'user') {
          parentNumId = Number(msgs[i].id)
          break
        }
      }
      if (!parentNumId) return

      // 保存旧版本 + 清空首条内容 + 移除该轮其余 assistant 消息（保留下一条 user 及之后）
      const oldVersion: MessageVersion = {
        id: assistantMsg.id,
        content: assistantMsg.content,
        reasoning: assistantMsg.reasoning,
        totalTokens: assistantMsg.totalTokens,
        createdAt: assistantMsg.timestamp,
      }
      const oldVersions = assistantMsg.versions ?? []
      const endIdx = msgs.findIndex((m, i) => i > idx && m.role === 'user')
      const sliceEnd = endIdx < 0 ? msgs.length : endIdx
      setMessages(
        msgs
          .map((m, i) =>
            i === idx
              ? {
                ...m,
                content: '',
                reasoning: undefined,
                totalTokens: undefined,
                streaming: true,
                typewriter: true,
                tools: [],
                messageIndex: 0,
                versions: [...oldVersions, oldVersion],
                currentVersionIndex: oldVersions.length,
              }
              : m,
          )
          .filter((_m, i) => i <= idx || i >= sliceEnd),
      )
      reducerRef.current.setStreamingId(assistantMsgId)

      // 取消上一次未完成的请求
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setIsReplying(true)
      try {
        const { stream } = await streamRegenerate(
          conversationIdRef.current,
          parentNumId,
          {
            stream: options.streamMode,
            splitReply: options.segmentedMode,
            // 重新生成也要用同一个自建模型，否则会悄悄换成平台模型并扣积分
            userModel: await buildChatUserModel(
              conversationModelKey(conversationIdRef.current, undefined),
              agentId ?? 0,
            ),
            userModels: await buildChatUserModels(
              conversationIdRef.current || '',
              agentId && agentId > 0 ? agentId : undefined,
            ),
          },
          controller.signal,
        )
        const reducer = reducerRef.current
        const dispatch = (event: string, payload: SSEPayload) => {
          if (event === 'done') {
            applyDoneImmediately(payload)
            return
          }
          queueStreamEvent(event, payload)
        }
        await parseSSEStream(stream, dispatch, () => { }, controller.signal)
        flushPendingEvents()
        setMessages((prev) => reducer.endStreaming(prev))
        onConversationsChanged?.()
      } catch (err) {
        flushPendingEvents()
        const msg = err instanceof Error ? err.message : String(err)
        // 把错误信息写入当前流式气泡，用户可直接在对话中看到（如积分不足）
        setMessages((prev) => {
          const ended = reducerRef.current.endStreaming(prev)
          return ended.map((m) =>
            m.id === reducerRef.current.getStreamingId()
              ? { ...m, content: m.content || msg, retryable: true }
              : m,
          )
        })
        setError(msg)
      } finally {
        setIsReplying(false)
      }
    },
    [
      isReplying,
      options,
      onConversationsChanged,
      queueStreamEvent,
      flushPendingEvents,
      applyDoneImmediately,
    ],
  )

  /** 编辑用户消息并重新生成（截断后续消息，流式替换） */
  const editMessage = useCallback(
    async (userMsgId: string, newContent: string) => {
      const content = newContent.trim()
      if (!content || isReplying) return
      const msgs = messagesRef.current
      const idx = msgs.findIndex((m) => m.id === userMsgId)
      if (idx < 0) return
      const userMsg = msgs[idx]
      if (userMsg.role !== 'user') return
      const userNumId = Number(userMsg.id)
      if (!userNumId) return

      // 本地：更新用户消息 + 截断后续 + 新建流式气泡
      const aid = `a-${Date.now()}`
      setMessages([
        ...msgs.slice(0, idx),
        { ...userMsg, content, retryable: false },
        {
          id: aid,
          role: 'assistant',
          content: '',
          time: '',
          timestamp: Date.now(),
          streaming: true,
          typewriter: true,
          tools: [],
          messageIndex: 0,
        },
      ])
      reducerRef.current.setStreamingId(aid)

      // 取消上一次未完成的请求
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setIsReplying(true)
      try {
        const { stream } = await streamEditMessage(
          conversationIdRef.current,
          userNumId,
          {
            content,
            stream: options.streamMode,
            splitReply: options.segmentedMode,
            userModel: await buildChatUserModel(
              conversationModelKey(conversationIdRef.current, undefined),
              agentId ?? 0,
            ),
            userModels: await buildChatUserModels(
              conversationIdRef.current || '',
              agentId && agentId > 0 ? agentId : undefined,
            ),
          },
          controller.signal,
        )
        const reducer = reducerRef.current
        const dispatch = (event: string, payload: SSEPayload) => {
          if (event === 'done') {
            applyDoneImmediately(payload)
            return
          }
          queueStreamEvent(event, payload)
        }
        await parseSSEStream(stream, dispatch, () => { }, controller.signal)
        flushPendingEvents()
        setMessages((prev) => reducer.endStreaming(prev))
        onConversationsChanged?.()
      } catch (err) {
        flushPendingEvents()
        const msg = err instanceof Error ? err.message : String(err)
        // 把错误信息写入当前流式气泡，用户可直接在对话中看到（如积分不足）
        setMessages((prev) => {
          const ended = reducerRef.current.endStreaming(prev)
          return ended.map((m) =>
            m.id === reducerRef.current.getStreamingId()
              ? { ...m, content: m.content || msg, retryable: true }
              : m,
          )
        })
        setError(msg)
      } finally {
        setIsReplying(false)
      }
    },
    [
      isReplying,
      options,
      onConversationsChanged,
      queueStreamEvent,
      flushPendingEvents,
      applyDoneImmediately,
    ],
  )

  /** 重试最近一轮：移除失败气泡后，用上一条用户消息文本重跑当前轮（不重复追加用户消息） */
  const retry = useCallback(() => {
    if (isReplying) return
    const lastUserText = [...messagesRef.current]
      .reverse()
      .find((item) => item.role === 'user')?.content
    const text = lastSentTextRef.current || lastUserText || ''
    if (!text) return
    // 只移除末尾的失败助手气泡（retryable）；用户消息保留，UI 始终只有一条
    setMessages((prev) => {
      const last = prev[prev.length - 1]
      if (last?.retryable) return prev.slice(0, -1)
      return prev
    })
    startTurnWithoutUserBubble(text)
  }, [isReplying, startTurnWithoutUserBubble])

  return {
    messages,
    setMessages,
    setHistoryMessages,
    isReplying,
    error,
    setError,
    send,
    stop,
    regenerate,
    editMessage,
    retry,
    conversationIdRef,
  }
}
