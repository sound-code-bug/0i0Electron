/**
 * 微信消息路由器：监听 ClawBot 网关消息，调用 /client/chat SSE 流式对话，
 * 将 AI 回复回发微信，实现"微信 ↔ AI 对话"完整闭环。
 *
 * 挂载于 MainLayout（全布局常驻，无 UI），与 ProactivePollPump 模式一致。
 *
 * 会话映射：微信用户 ID ↔ conversation uuid，持久化到 localStorage，与 App 内对话历史共享。
 */
import { useEffect, useRef } from 'react'
import { loadSelection } from '@/services/ai-selection'
import {
  streamChat,
  startConversation,
  parseSSEStream,
  type SSEPayload,
  type ToolResultPayload,
} from '@/services/api/client-chat'
import { getHomeAssistant } from '@/services/api/client-characters'
import { getClientToken } from '@/services/api'
import { executeAgentTool, hasAgentTools } from '@/services/agent-tools'
import { getClientRuntimeContext } from '@/services/client-context'
import { loadWechatSelection } from '@/services/wechat-selection'
import { splitWechatReply } from '@/services/wechat-reply'
import { sendMessageNotification } from '@/services/notification'
import { getActiveConversationUuid } from '@/components/ProactivePollPump'
import {
  MAX_IDENTICAL_TOOL_CALLS,
  MAX_TOOL_ROUNDS,
  repeatedToolCallResult,
  resolveToolRoundBudget,
  toolCallSignature,
} from '@/pages/dialogue/utils/tool-loop'
import {
  getWechatPreferredConversationUuid,
  rememberWechatContext,
  WECHAT_STREAM_EVENT,
  WECHAT_STREAM_END,
} from '@/services/wechat-sync'
import {
  wechatStreamBufferStart,
  wechatStreamBufferPush,
  wechatStreamBufferEnd,
} from '@/services/wechat-sync'
import type { WechatMessage } from '@/types/wechat-gateway'

/** 微信用户 → 对话 UUID 映射（localStorage 键） */
const CONV_MAP_KEY = 'wechat-conversation-map'
/** 最近一条微信消息（localStorage 键，微信弹窗展示"最近收到"） */
const LAST_MSG_KEY = 'wechat-last-message'

interface ConvMap {
  [wechatUserId: string]: string
}

function loadConvMap(): ConvMap {
  try {
    const raw = localStorage.getItem(CONV_MAP_KEY)
    return raw ? (JSON.parse(raw) as ConvMap) : {}
  } catch {
    return {}
  }
}

function saveConvMap(map: ConvMap): void {
  try {
    localStorage.setItem(CONV_MAP_KEY, JSON.stringify(map))
  } catch {
    // 存储失败静默
  }
}

/** 会话 uuid 失效类后端错误（重建新会话即可恢复） */
function isConversationError(message: string): boolean {
  return /对话不存在|无权访问|已删除|不存在/.test(message)
}

/** Agent 无效/未发布/未配置类后端错误（去掉 agent_id 用默认/会话绑定角色即可恢复） */
function isAgentError(message: string): boolean {
  // 注意：后端找不到指定 agent_id 时返回"暂未配置默认 Agent"，此时去掉 agentId 改用默认角色即可恢复，
  // 因此这里不排除该文案。仅当 agentId 本身就为空时，fallback 的 Boolean(agentId) 守卫才会跳过重试。
  return /Agent|智能体|尚未发布|未配置|模型不存在/.test(message)
}

/**
 * 微信首条消息没有会话 UUID。必须先用 /client/conversations/start 创建会话，
 * 否则 /client/chat 的 uuid 校验会失败并返回 302 HTML。
 */
async function createWechatConversation(
  preferredAgentId?: number,
): Promise<{ agentId: number; uuid: string }> {
  const tryStart = async (agentId?: number) => {
    if (!agentId || agentId <= 0) return null
    try {
      const started = await startConversation(agentId)
      const uuid = String(started?.data?.uuid ?? '').trim()
      if (started?.status === 200 && uuid) {
        return { agentId, uuid }
      }
    } catch {
      // 微信选择里保存的角色可能已被删除/下架，继续尝试默认助手。
    }
    return null
  }

  const preferred = await tryStart(preferredAgentId)
  if (preferred) return preferred

  try {
    const home = await getHomeAssistant()
    const homeId = Number(home?.data?.id ?? 0)
    const fallback = await tryStart(homeId)
    if (fallback) return fallback
  } catch {
    // 继续抛出统一错误。
  }

  throw new Error('没有可用的默认角色，请先在客户端选择角色')
}

/**
 * 带降级重试的流式对话：
 * 按"原参数 → 去掉失效 uuid → 去掉失效 agent → 全新对话默认 Agent"的顺序尝试，
 * 仅在后端明确返回可恢复错误时继续降级，其余错误（未登录/积分不足/技能失败等）直接抛出。
 */
async function streamChatWithFallback(
  message: string,
  conversationUuid: string | undefined,
  agentId: number | undefined,
  signal: AbortSignal,
  allowAgentSwitch = false,
  useAgentTools = false,
  toolResults?: ToolResultPayload[],
): Promise<{
  response: Response
  stream: ReadableStream<Uint8Array>
  usedUuid?: string
  usedAgentId?: number
}> {
  const attempt = async (uuid: string | undefined, ag: number | undefined) => {
    const res = await streamChat(
      {
        message,
        ...(uuid ? { conversationUuid: uuid } : {}),
        ...(ag ? { agentId: ag } : {}),
        ...(allowAgentSwitch ? { allowAgentSwitch: true } : {}),
        useAgentTools: useAgentTools ? true : undefined,
        toolResults: toolResults && toolResults.length ? toolResults : undefined,
        stream: true,
        splitReply: true,
        clientContext: getClientRuntimeContext(undefined, false, uuid),
      },
      signal,
    )
    return {
      stream: res.stream,
      response: res.response,
      usedUuid: uuid,
      usedAgentId: ag,
    }
  }

  /** 会话失效时先建一个新会话，再用它的 uuid 重试 */
  const startFresh = async (
    preferredAgentId: number | undefined,
    reason: string,
  ) => {
    console.warn('[wechat-routing] 会话/角色失效，改用新会话重试:', {
      reason,
      preferredAgentId,
    })
    const started = await createWechatConversation(preferredAgentId)
    return attempt(started.uuid, started.agentId)
  }

  try {
    return await attempt(conversationUuid, agentId)
  } catch (err) {
    const msg = (err as Error).message || ''
    const convError = Boolean(conversationUuid) && isConversationError(msg)
    const agentError = Boolean(agentId) && isAgentError(msg)
    if (!convError && !agentError) throw err

    // 注意：uuid 是 /client/chat 的必填参数。旧实现「去掉 uuid 再重试」会被后端
    // 校验拦截并 302 到 HTML 首页，前端只会看到「非流式响应」这种无意义报错；
    // 所以这里必须先建出新会话再重试。
    try {
      return await startFresh(agentError ? undefined : agentId, msg)
    } catch (err2) {
      const msg2 = (err2 as Error).message || ''
      // 新会话仍失败：多半是所选角色本身不可用，换默认角色再建一次。
      if (isAgentError(msg2) || isConversationError(msg2)) {
        return await startFresh(undefined, msg2)
      }
      throw err2
    }
  }
}

/** 微信消息路由器（无 UI，常驻） */
export default function WechatMessageRouter() {
  const activeStreams = useRef<Map<string, AbortController>>(new Map())

  useEffect(() => {
    const gw = window.wechatGateway
    if (!gw) return

    const unsub = gw.onMessage(async (msg: WechatMessage) => {
      console.log('[wechat-routing] 收到微信消息:', {
        id: msg.id,
        from: msg.from,
        text: msg.text.slice(0, 60),
        hasContext: Boolean(msg.context_token),
      })
      // 只处理文本消息
      if (msg.type !== 'text' || !msg.text.trim()) return

      // 会话映射（登录前也要读取，便于确认客户端已收到并展示）
      const convMap = loadConvMap()
      let conversationUuid: string | undefined =
        convMap[msg.from] || getWechatPreferredConversationUuid() || undefined

      // 客户端已收到微信消息：记录最近消息 + 广播 + 系统通知/应用内弹窗
      const recordReceived = (loggedOut: boolean) => {
        const preview = msg.text.trim().slice(0, 60)
        try {
          localStorage.setItem(
            LAST_MSG_KEY,
            JSON.stringify({ text: preview, ts: Date.now() }),
          )
        } catch {
          // 存储失败静默
        }
        window.dispatchEvent(
          new CustomEvent('wechat-received', {
            detail: { text: preview, ts: Date.now() },
          }),
        )
        // 正在查看该会话（窗口聚焦 + 会话匹配）时不打扰
        const watching =
          document.hasFocus() &&
          !!conversationUuid &&
          conversationUuid === getActiveConversationUuid()
        if (!watching) {
          void sendMessageNotification({
            title: loggedOut ? '微信收到新消息（未登录）' : '微信收到新消息',
            body: msg.text.trim().slice(0, 80),
            source: '微信 ClawBot',
            route: '/dialogue',
            ...(conversationUuid ? { conversationId: conversationUuid } : {}),
          })
        }
      }

      // 记录该微信用户最近一次入站消息的 context_token（客户端回发 AI 回复时需要回传）
      rememberWechatContext(msg.from, msg.context_token)

      // 未登录时不回复微信消息，登录后再恢复
      if (!getClientToken()) {
        recordReceived(true)
        return
      }
      recordReceived(false)

      // 取消该用户已有的活跃流（用户连续发消息时覆盖上一条未完成的回复）
      const existing = activeStreams.current.get(msg.from)
      if (existing) {
        existing.abort()
      }

      const abortController = new AbortController()
      activeStreams.current.set(msg.from, abortController)

      // 用于跟踪 conversation_id（新会话由后端 start 事件返回，降级后也以 start 为准）
      let backendUuid = conversationUuid ?? ''
      // 同一轮消息的稳定事件 ID（user/reply 共用，客户端按 id 去重）
      const eventId = `wechat-${msg.id}`
      let userEventDispatched = false
      const dispatchUserEvent = (uuid: string) => {
        if (userEventDispatched) return
        userEventDispatched = true
        window.dispatchEvent(
          new CustomEvent('wechat-message', {
            detail: {
              id: eventId,
              userContent: msg.text,
              replyContent: '',
              conversationUuid: uuid,
            },
          }),
        )
      }
      let timedOut = false
      let sawStart = false
      let connectTimer: ReturnType<typeof setTimeout> | null = null
      let startTimer: ReturnType<typeof setTimeout> | null = null
      let totalTimer: ReturnType<typeof setTimeout> | null = null

      try {
        // 获取智能体 ID：优先微信专属角色，未设置时回退到 App 内全局角色选择
        const wechatSelection = loadWechatSelection()
        let agentId = wechatSelection.agentId ?? loadSelection().agentId

        // 微信首次对话没有 uuid：先创建会话，避免 /client/chat 校验失败返回 302。
        if (!conversationUuid) {
          const started = await createWechatConversation(agentId)
          conversationUuid = started.uuid
          agentId = started.agentId
          backendUuid = conversationUuid
          convMap[msg.from] = conversationUuid
          saveConvMap(convMap)
          console.log('[wechat-routing] 已创建微信会话:', {
            uuid: conversationUuid,
            agentId,
          })
        }

        console.log('[wechat-routing] 发起对话请求:', {
          from: msg.from,
          conversationUuid,
          agentId,
          hasToken: Boolean(getClientToken()),
          contextTokenLength: msg.context_token.length,
        })

        // 与 App 内对话对齐：本环境具备本地工具执行能力时开启 DB 工具，
        // 后端会按「用户已启用技能」装载工具，并经 LLM 意图路由裁剪下发；
        // 纯聊天/剧情轮由路由裁空 → 仍走轻量分支，与 App 行为一致。
        const agentToolsEnabled = hasAgentTools()

        // 多轮工具循环：技能/工具请求下模型会发起本地工具调用（联网/终端/文件/
        // 浏览器），前端执行 executeAgentTool 后携带 tool_results 回传续传轮，
        // 与 App 内 runTurn 行为一致；无工具调用的轮次单轮即结束。
        let fullReply = ''
        // 后端分段回复会递增 message_index；记录下来用于在正文里补段落分隔
        let currentMessageIndex = -1
        let sseErrorMsg = ''
        let currentUuid: string | undefined = conversationUuid // 降级/新建会话后以最新为准
        let pendingMessage = msg.text
        let toolResults: ToolResultPayload[] | undefined
        let toolRound = 0
        // 与 App 内一致：出现桌面控制工具时放宽轮次预算。
        let toolRoundBudget = MAX_TOOL_ROUNDS
        let firstRound = true
        /** 工具轮次耗尽 / 连续失败后强制收尾：关闭工具并让模型直接作答 */
        let forceFinal = false
        /** 同一「工具 + 参数」的连续调用次数（与 App 内 runTurn 一致） */
        const toolAttempts = new Map<string, number>()
        let lastToolSignature = ''
        /** 连续多少轮工具结果全部失败（≥3 时收尾，避免模型不停换参数重试） */
        let failedToolRounds = 0

        // 实时广播当前 SSE 事件：App 内正在查看该会话的 ChatPanel 收到后，
        // 用与普通对话一致的 streamReducer 合成流式气泡 → 微信对话逐字上屏。
        // uuid 取最新值（新建 / 降级后以后端回传为准）。
        const liveUuid = () => backendUuid || currentUuid || conversationUuid || ''
        const emitStream = (event: string, payload: SSEPayload) => {
          const target = liveUuid()
          if (!target) return
          wechatStreamBufferPush(target, event, payload as Record<string, unknown>)
          window.dispatchEvent(
            new CustomEvent(WECHAT_STREAM_EVENT, {
              detail: { conversationUuid: target, event, payload },
            }),
          )
        }

        for (;;) {
          // 新一轮请求的 message_index 从 0 重新开始，重置后正文才会补段落分隔
          currentMessageIndex = -1
          // 流式对话（带降级重试：失效 uuid / Agent 自动清除后重试）
          // 微信路由始终允许在已有对话中切换角色，避免微信角色选择对已有会话失效
          connectTimer = setTimeout(() => {
            timedOut = true
            abortController.abort()
          }, 30_000)
          const { response, stream, usedUuid } = await streamChatWithFallback(
            pendingMessage,
            currentUuid,
            agentId,
            abortController.signal,
            true,
            agentToolsEnabled && !forceFinal,
            toolResults,
          )
          if (connectTimer) {
            clearTimeout(connectTimer)
            connectTimer = null
          }

          const contentType = response.headers.get('content-type') ?? ''
          if (!contentType.includes('text/event-stream')) {
            const raw = await response.text().catch(() => '')
            throw new Error(
              `后端未返回流式响应（HTTP ${response.status}）${
                raw ? `：${raw.replace(/\s+/g, ' ').slice(0, 120)}` : ''
              }`,
            )
          }

          // 降级后可能清除了失效 uuid：用返回的 uuid 保持会话映射一致
          if (usedUuid !== currentUuid) {
            currentUuid = usedUuid
            if (usedUuid) {
              backendUuid = usedUuid ?? ''
              if (convMap[msg.from] !== backendUuid) {
                convMap[msg.from] = backendUuid
                saveConvMap(convMap)
              }
            }
          }

          const pendingToolCalls: Array<{
            tool_call_id: string
            name: string
            arguments: string
          }> = []
          let awaitingTools = false

          startTimer = setTimeout(() => {
            if (!sawStart) {
              timedOut = true
              abortController.abort()
            }
          }, 15_000)
          totalTimer = setTimeout(() => {
            timedOut = true
            abortController.abort()
          }, 120_000)

          await parseSSEStream(
            stream,
            (event: string, payload: SSEPayload) => {
              // 后端模型/工具流内错误：收集原因，流结束后若无正文则告知用户
              if (event === 'error') {
                sseErrorMsg = String(payload.message ?? '')
                emitStream('error', payload)
                return
              }
              // 捕获会话 conversation_id（新会话由后端 start 事件返回；降级后此处为权威 uuid）
              if (event === 'start' && payload.conversation_id) {
                sawStart = true
                if (startTimer) {
                  clearTimeout(startTimer)
                  startTimer = null
                }
                const startedUuid = String(payload.conversation_id)
                backendUuid = startedUuid
                if (convMap[msg.from] !== backendUuid) {
                  convMap[msg.from] = backendUuid
                  saveConvMap(convMap)
                }
                // 后端已落库用户消息：仅首轮同步到客户端，工具续传轮不重复派发
                if (firstRound) {
                  wechatStreamBufferStart(startedUuid, msg.text)
                  dispatchUserEvent(startedUuid)
                }
              }
              // 捕获 chunk 事件，收集文本
              if (event === 'chunk' && payload.content) {
                const chunkIndex =
                  typeof payload.message_index === 'number'
                    ? payload.message_index
                    : 0
                // 分段回复换段时补一个空行：微信侧按空行拆成多个气泡发送。
                if (chunkIndex !== currentMessageIndex) {
                  currentMessageIndex = chunkIndex
                  if (fullReply.trim()) fullReply += '\n\n'
                }
                fullReply += String(payload.content)
              }
              // 收集模型发起的本地工具调用（awaiting_tools 后由本地执行器处理）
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
              // 实时转发：App 内打开该会话的 ChatPanel 用同一 reducer 合成流式气泡。
              // start（拿 uuid）需先于 dispatchUserEvent 完成广播，保证用户气泡先上屏。
              emitStream(event, payload)
            },
            () => {
              // 流结束
            },
            abortController.signal,
          )
          if (startTimer) {
            clearTimeout(startTimer)
            startTimer = null
          }
          if (totalTimer) {
            clearTimeout(totalTimer)
            totalTimer = null
          }

          firstRound = false

          // 无工具调用（或已报错 / 已强制收尾）：本轮内容即为最终回答
          if (
            sseErrorMsg !== '' ||
            forceFinal ||
            !(awaitingTools && pendingToolCalls.length > 0)
          ) {
            break
          }

          // 本地工具：与 App 内 runTurn 一致地执行并回传 tool_results
          toolRound += 1
          const results: ToolResultPayload[] = []
          toolRoundBudget = resolveToolRoundBudget(
            pendingToolCalls.map((call) => call.name),
            toolRoundBudget,
          )
          if (toolRound > toolRoundBudget) {
            // 轮次耗尽：关闭工具并让模型立即基于已获得的信息直接作答，避免无限工具研究
            forceFinal = true
            for (const call of pendingToolCalls) {
              const result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments || '{}',
                content: JSON.stringify({
                  ok: false,
                  error: '本轮工具调用次数已达上限，请立即基于已获得的信息直接回答用户。',
                }),
              }
              results.push(result)
              // 广播工具结果：消费端把 running 工具条更新为已完成（受限提示）
              emitStream('tool_result', { ...result })
            }
          } else {
            for (const call of pendingToolCalls) {
              if (abortController.signal.aborted) break
              // 同一「工具 + 参数」连续调用超过上限：跳过执行并回传结构化失败，
              // 防止模型在原地重复同一个调用把轮次和额度耗光。
              const signature = toolCallSignature(call)
              if (signature !== lastToolSignature) {
                toolAttempts.clear()
                lastToolSignature = signature
              }
              const attempts = (toolAttempts.get(signature) ?? 0) + 1
              toolAttempts.set(signature, attempts)
              if (attempts > MAX_IDENTICAL_TOOL_CALLS) {
                const repeated = repeatedToolCallResult(call)
                results.push(repeated)
                emitStream('tool_result', { ...repeated })
                continue
              }

              const result = await executeAgentTool(call, {
                conversationId: liveUuid(),
                agentId,
              })
              results.push(result)
              // 广播工具结果：消费端把 running 工具条更新为已完成（含返回内容）
              emitStream('tool_result', { ...result })
            }
            if (abortController.signal.aborted) {
              throw new DOMException('aborted', 'AbortError')
            }

            // 连续 3 轮工具结果全部失败 → 停止继续调用，让模型直接收尾
            const allFailed =
              results.length > 0 &&
              results.every((item) => {
                try {
                  const parsed = JSON.parse(item.content) as { ok?: unknown }
                  return parsed?.ok === false
                } catch {
                  return true
                }
              })
            failedToolRounds = allFailed ? failedToolRounds + 1 : 0
            if (failedToolRounds >= 3) {
              forceFinal = true
            }
          }
          toolResults = results
          pendingMessage = ''
          // continue：携带工具结果发起续传轮，直到模型给出最终文本
        }

        // 整轮结束（含工具续传轮）：广播流式结束事件。
        // 消费端 ChatPanel 据此结束流式气泡，并记录该轮用户文本 → 在后续
        // wechat-message 广播时跳过整段 append（实时流已逐字展示过，避免重复）。
        const streamEndUuid = backendUuid || currentUuid || conversationUuid || ''
        if (streamEndUuid) {
          wechatStreamBufferEnd(streamEndUuid)
          window.dispatchEvent(
            new CustomEvent(WECHAT_STREAM_END, {
              detail: {
                conversationUuid: streamEndUuid,
                userContent: msg.text,
              },
            }),
          )
        }

        // 模型流式返回了 error（或完成但无正文）：把原因回发微信，避免"无声失败"
        if (!fullReply.trim()) {
          const sseNotice = sseErrorMsg
            ? `抱歉，AI 回复生成失败。原因：${sseErrorMsg}`
            : '抱歉，AI 没有返回有效内容，请稍后再试。'
          if (sseErrorMsg) {
            console.warn('[wechat-routing] 微信对话流内错误:', sseErrorMsg)
          }
          const sendRes = await gw.sendMessage(
            msg.from,
            sseNotice,
            msg.context_token,
          )
          if (!sendRes?.success) {
            console.warn('[wechat-routing] 兜底提示发送微信失败:', {
              from: msg.from,
              error: sendRes?.error,
            })
          }
        }

        // 发送 AI 回复：按段落拆成多条微信消息，读起来是连续的几个气泡
        if (fullReply.trim()) {
          const parts = splitWechatReply(fullReply)
          for (let index = 0; index < parts.length; index += 1) {
            const sendRes = await gw.sendMessage(
              msg.from,
              parts[index],
              msg.context_token,
            )
            if (!sendRes?.success) {
              console.warn('[wechat-routing] AI 回复发送微信失败:', {
                from: msg.from,
                index,
                error: sendRes?.error,
              })
              break
            }
            // 相邻气泡之间留一点间隔，保证微信侧顺序稳定
            if (index < parts.length - 1) {
              await new Promise((resolve) => setTimeout(resolve, 320))
            }
          }
        }

        // 如果在流过程中获取到了新 UUID，并且在 SSE 结束后还没持久化，再写一次
        if (backendUuid && backendUuid !== convMap[msg.from]) {
          convMap[msg.from] = backendUuid
          saveConvMap(convMap)
        }

        // 微信对话同步到 App 对话历史：广播事件，触发对话页刷新会话列表 +
        // 当前正在查看该会话时实时追加消息（微信消息已通过 /client/chat 落库到
        // 同一后端会话，此处仅做前端实时同步，不重复写入后端）。
        // currentUuid 优先：首轮降级/新建会话后以实际使用的 uuid 为准。
        const finalUuid = backendUuid || currentUuid || conversationUuid || ''
        if (finalUuid) {
          dispatchUserEvent(finalUuid)
          window.dispatchEvent(
            new CustomEvent('wechat-message', {
              detail: {
                id: eventId,
                userContent: msg.text,
                replyContent: fullReply.trim(),
                conversationUuid: finalUuid,
              },
            }),
          )
        }
      } catch (err: unknown) {
        const name = (err as Error).name
        if (name === 'AbortError') {
          // 被新消息覆盖时正常退出；超时则给微信回一条明确提示。
          if (timedOut) {
            try {
              await gw.sendMessage(
                msg.from,
                '抱歉，AI 回复超时，请稍后再试。',
                msg.context_token,
              )
            } catch {
              // 静默
            }
          }
        } else {
          const errMsg = (err as Error).message || String(err)
          console.error('[wechat-routing] 微信消息处理失败:', msg.id, errMsg, {
            from: msg.from,
            conversationUuid,
          })
          // 已绑定过会话（convMap 命中）时，即使 AI 回复失败也先把用户消息同步到客户端
          const fallbackUuid = backendUuid || conversationUuid
          if (fallbackUuid) {
            dispatchUserEvent(fallbackUuid)
          }
          // 请求失败：构造对用户更有用的错误提示
          let notice = '抱歉，当前无法处理你的消息，请稍后再试。'
          if (/未登录|登录/.test(errMsg)) {
            notice = '抱歉，账号登录已失效，请先在客户端重新登录后再试。'
          } else if (errMsg && !/抱歉/.test(errMsg)) {
            notice = `抱歉，当前无法处理你的消息。原因：${errMsg}`
          }
          try {
            await gw.sendMessage(msg.from, notice, msg.context_token)
          } catch {
            // 静默
          }
        }
      } finally {
        if (connectTimer) clearTimeout(connectTimer)
        if (startTimer) clearTimeout(startTimer)
        if (totalTimer) clearTimeout(totalTimer)
        activeStreams.current.delete(msg.from)
        // 兜底广播流式结束：正常路径已在整轮后广播过（此处重复幂等无害），
        // 主要覆盖 abort（新消息覆盖）/ 异常分支，保证消费端不会残留 streaming 气泡。
        // 注意：currentUuid 声明在 try 作用域内，此处不可用，用外层可见的 backendUuid 兜底。
        const endUuid = backendUuid || conversationUuid || ''
        if (endUuid) {
          wechatStreamBufferEnd(endUuid)
          window.dispatchEvent(
            new CustomEvent(WECHAT_STREAM_END, {
              detail: {
                conversationUuid: endUuid,
                userContent: msg.text,
              },
            }),
          )
        }
      }
    })

    return () => {
      unsub()
      // 清理所有活跃流
      for (const ctrl of activeStreams.current.values()) {
        ctrl.abort()
      }
      activeStreams.current.clear()
    }
  }, [])

  // 无 UI
  return null
}
