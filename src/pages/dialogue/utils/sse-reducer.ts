import type {
  SSEPayload,
  ToolResultPayload,
  WebSearchSummary,
} from '@/services/api/client-chat'
import type { MessageView, ToolCallInput, ToolRecord } from '../types'
import { describeToolCall } from '@/services/agent-tools'

/**
 * SSE 事件 → 消息列表状态更新的纯函数封装。
 *
 * 将流式对话过程中的事件处理从页面组件中抽离：
 * - 输入：当前 messages + 单个 SSE 事件
 * - 输出：新的 messages 数组（无副作用，便于单元测试）
 *
 * 支持分段回复（split_reply）：chunk 事件携带 message_index 时，
 * 序号变化即代表进入下一句，自动结束当前气泡并新建一条 assistant 气泡。
 */

export interface StreamReducerOptions {
  /** 生成新流式气泡 id（默认时间戳自增） */
  nextId?: () => string
  /** start / done 事件回传 conversation_id（外部写入 ref） */
  onConversationId?: (id: string) => void
  /** start 事件回传后端下发的角色信息（agent_name / agent_icon，用于新对话头像兜底） */
  onAgentInfo?: (info: { name: string; icon: string }) => void
}

export interface StreamReducer {
  /** 处理单个 SSE 事件，返回新的 messages 数组 */
  reduce: (messages: MessageView[], event: string, payload: SSEPayload) => MessageView[]
  /** 设置当前流式气泡 id（发送消息时指向新气泡） */
  setStreamingId: (id: string) => void
  /** 获取当前流式气泡 id */
  getStreamingId: () => string
  /** 结束当前流式气泡（streaming: false），用于 done / error / 中止 */
  endStreaming: (messages: MessageView[]) => MessageView[]
}

/** 从 payload 中安全提取字符串字段 */
function str(payload: SSEPayload, key: string): string {
  const v = payload[key]
  return typeof v === 'string' ? v : ''
}

/** 将 tool_call 事件 / 非流式 tool_calls 统一为本地执行所需的调用信息 */
export function toToolCall(payload: SSEPayload | ToolCallInput): ToolResultPayload {
  return {
    tool_call_id: String(payload.tool_call_id ?? ''),
    name: String(payload.name ?? ''),
    arguments: String(payload.arguments ?? ''),
    content: '',
  }
}

/** 构造工具记录（running） */
export function toRunningRecord(tc: ToolResultPayload): ToolRecord {
  return {
    id: tc.tool_call_id,
    name: tc.name,
    args: tc.arguments,
    label: describeToolCall(tc.name, tc.arguments),
    status: 'running',
    startedAt: Date.now(),
  }
}

export function createStreamReducer(opts: StreamReducerOptions = {}): StreamReducer {
  let seq = 0
  const nextId = opts.nextId ?? (() => `a-${Date.now()}-${++seq}`)
  let streamingId = ''

  /** 结束指定气泡的流式状态 */
  const finish = (messages: MessageView[], id: string): MessageView[] =>
    messages.map((m) => (m.id === id && m.streaming ? { ...m, streaming: false } : m))

  /** 结束所有流式气泡（正常 done 时不能把仍在等待执行的工具误标为中断） */
  const finishAll = (messages: MessageView[]): MessageView[] =>
    messages.map((m) => (m.streaming ? { ...m, streaming: false } : m))

  /** 流已中止或报错：结束生成态，并终止所有无法再完成的 running 工具。 */
  const interruptAll = (messages: MessageView[]): MessageView[] =>
    finishAll(messages).map((message) => {
      if (message.role !== 'assistant' || !message.tools?.length) {
        return message
      }
      let changed = false
      const tools = message.tools.map((tool) => {
        if (tool.status !== 'running') return tool
        changed = true
        return {
          ...tool,
          status: 'error' as const,
          result:
            tool.result ||
            JSON.stringify({
              ok: false,
              interrupted: true,
              error: '对话已中断，工具执行未完成',
            }),
        }
      })
      return changed ? { ...message, tools } : message
    })

  /** 按 id 就地更新一条消息（不存在则无变化） */
  const patchById = (messages: MessageView[], id: string, patch: Partial<MessageView>): MessageView[] =>
    messages.map((m) => (m.id === id ? { ...m, ...patch } : m))

  /**
   * 定位「当前流式气泡」。
   *
   * 只依赖 messages 入参，不依赖 streamingId：React 18 StrictMode 在开发模式下
   * 会把 setState 的 updater 执行两次并采用第二次的结果。若这里直接读 streamingId，
   * 第二次执行时它已被上一次执行推进过，在 messages 里找不到对应气泡，
   * 就会被判定为「需要新建气泡」，导致同一个 message_index 的内容被劈成两个气泡
   * （后端 3 段 → 前端 4 段，且首段被截断）。
   *
   * 兜底规则：streamingId 在 messages 中不存在时，取最后一个仍在流式的 assistant 气泡。
   */
  const findStreaming = (messages: MessageView[]): MessageView | undefined => {
    const byId = messages.find((m) => m.id === streamingId)
    if (byId) return byId
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role === 'assistant' && m.streaming) return m
    }
    return undefined
  }

  const reduce = (messages: MessageView[], event: string, payload: SSEPayload): MessageView[] => {
    switch (event) {
      case 'start': {
        if (typeof payload.conversation_id === 'string') {
          opts.onConversationId?.(payload.conversation_id)
        }
        // 新对话等场景下角色头像可能缺失，用后端 start 事件下发的 agent 信息兜底
        const agentName = str(payload, 'agent_name')
        const agentIcon = str(payload, 'agent_icon')
        if (agentName || agentIcon) {
          opts.onAgentInfo?.({ name: agentName, icon: agentIcon })
        }
        return messages
      }

      case 'chunk': {
        const content = str(payload, 'content')
        if (!content) return messages
        const messageIndex = typeof payload.message_index === 'number' ? payload.message_index : undefined

        const current = findStreaming(messages)
        // 需要新建气泡：无流式气泡 / 分段序号已切换。
        // 注意：send 时已预建 messageIndex=0 的流式气泡，is_first=true 的首条 chunk 应直接追加；
        // 不能用 is_first 强制新建，否则预建气泡被废弃，残留空气泡导致显示错位。
        const needNew =
          !current ||
          !current.streaming ||
          (messageIndex !== undefined && current.messageIndex !== messageIndex)

        if (!needNew) {
          return patchById(messages, current.id, { content: current.content + content })
        }

        // 结束旧流式气泡，再追加新句。
        // oldId 取实际定位到的气泡（而非可能被污染的 streamingId），
        // 否则旧气泡的 streaming 不会被置为 false，会同时出现两个「正在输入」光标。
        const oldId = current ? current.id : streamingId
        const id = nextId()
        streamingId = id
        const bubble: MessageView = {
          id,
          role: 'assistant',
          content,
          time: '',
          streaming: true,
          typewriter: true,
          tools: [],
          messageIndex,
        }
        return [...finish(messages, oldId), bubble]
      }

      case 'story_narration':
      case 'story_narration_replace': {
        const rootId = `story-${streamingId || nextId()}`
        const content = typeof payload.content === 'string' ? payload.content : ''
        if (!content) return messages
        const narrationId = `${rootId}-narration`
        const exists = messages.some((message) => message.id === narrationId)
        if (exists) {
          return messages.map((message) =>
            message.id === narrationId
              ? {
                  ...message,
                  content:
                    event === 'story_narration_replace'
                      ? content
                      : message.content + content,
                }
              : message,
          )
        }
        return [
          ...messages,
          {
            id: narrationId,
            role: 'narration',
            content,
            time: '',
          },
        ]
      }

      case 'story_dialogue_start': {
        const rootId = `story-${streamingId || nextId()}`
        const index = Number(payload.index ?? 0)
        const speaker = String(payload.speaker ?? '').trim()
        const content = String(payload.content ?? '').trim()
        if (!content) return messages
        const dialogueId = `${rootId}-dialogue-${index}`
        return [
          ...messages.filter((message) => message.id !== dialogueId),
          {
            id: dialogueId,
            role: 'assistant',
            content,
            time: '',
            speakerName: speaker || '角色',
            streaming: true,
          },
        ]
      }

      case 'story_dialogue_delta':
      case 'story_dialogue_replace': {
        const rootId = `story-${streamingId || nextId()}`
        const index = Number(payload.index ?? 0)
        const dialogueId = `${rootId}-dialogue-${index}`
        const content = String(payload.content ?? '')
        if (!content) return messages
        return messages.map((message) =>
          message.id === dialogueId
            ? {
                ...message,
                content:
                  event === 'story_dialogue_replace'
                    ? content
                    : message.content + content,
              }
            : message,
        )
      }

      case 'story':
      case 'story_complete': {
        const rootId = `story-${streamingId || nextId()}`
        const narration =
          typeof payload.narration === 'string' ? payload.narration.trim() : ''
        const dialogue = Array.isArray(payload.dialogue)
          ? payload.dialogue
          : []
        const streaming = event === 'story' && payload.streaming !== false
        const storyMessages: MessageView[] = []

        if (narration) {
          storyMessages.push({
            id: `${rootId}-narration`,
            role: 'narration',
            content: narration,
            time: '',
          })
        }

        dialogue.forEach((raw, index) => {
          const row =
            raw && typeof raw === 'object'
              ? (raw as Record<string, unknown>)
              : {}
          const speaker = String(row.speaker ?? '').trim()
          const content = String(row.content ?? '').trim()
          if (!content) return
          storyMessages.push({
            id: `${rootId}-dialogue-${index}`,
            role: 'assistant',
            content,
            time: '',
            speakerName: speaker || '角色',
            streaming,
          })
        })

        return [
          ...messages.filter(
            (message) =>
              message.id !== streamingId && !message.id.startsWith(rootId),
          ),
          ...storyMessages,
        ]
      }

      case 'reasoning': {
        const content = str(payload, 'content')
        if (!content) return messages
        const current = findStreaming(messages)
        if (!current) return messages
        return patchById(messages, current.id, { reasoning: (current.reasoning ?? '') + content })
      }

      case 'tool_call': {
        const tc = toToolCall(payload)
        const current = findStreaming(messages)
        if (!current) return messages
        return patchById(messages, current.id, {
          tools: [...(current.tools ?? []), toRunningRecord(tc)],
        })
      }

      case 'tool_result': {
        const toolId = str(payload, 'tool_call_id')
        const result =
          typeof payload.content === 'string' ? payload.content : JSON.stringify(payload.content ?? '')
        const current = findStreaming(messages)
        if (!current) return messages
        const tools = current.tools ?? []
        const exists = tools.some((t) => t.id === toolId)
        return patchById(messages, current.id, {
          tools: exists
            ? tools.map((t) => (t.id === toolId ? { ...t, status: 'done', result } : t))
            : [
                ...tools,
                {
                  id: toolId,
                  name: str(payload, 'name'),
                  args: str(payload, 'arguments'),
                  label: describeToolCall(str(payload, 'name'), str(payload, 'arguments')),
                  status: 'done',
                  result,
                },
              ],
        })
      }

      case 'done': {
        if (typeof payload.conversation_id === 'string') {
          opts.onConversationId?.(payload.conversation_id)
        }
        const memoryUsed = Number(payload.memory_used ?? 0)
        // 后端 done 只发 memory_enabled / memory_used，不发 memory_stored。
        const memoryStored = payload.memory_stored === true || memoryUsed > 0
        const patch: Partial<MessageView> = { hasMemory: memoryStored }
        if (typeof payload.points_consumed === 'number') {
          patch.pointsConsumed = payload.points_consumed
        }
        if (typeof payload.remaining_points === 'number') {
          patch.remainingPoints = payload.remaining_points
        }
        const webSearch =
          payload.web_search &&
          typeof payload.web_search === 'object'
            ? (payload.web_search as WebSearchSummary)
            : null
        if (webSearch && Number(webSearch.count) > 0) {
          patch.webSearch = {
            ...webSearch,
            count: Number(webSearch.count),
            sites: Array.isArray(webSearch.sites) ? webSearch.sites : [],
          }
        }
        // 服务端完整正文：剧情模式与审查改写放在 reply，其余模式放在 content。
        // 只读 reply 会让角色扮演模式的「尾部 chunk 丢失」兜底彻底失效。
        const serverReply =
          typeof payload.reply === 'string' && payload.reply !== ''
            ? payload.reply
            : typeof payload.content === 'string'
              ? payload.content
              : ''
        const current = findStreaming(messages)
        // 无 chunk 内容的回复：用服务端正文填充空气泡
        if (!current?.content && serverReply) {
          patch.content = serverReply
        }
        // 输出侧审查把越界内容改写了：整体替换已经流出的正文。
        if (payload.replace_content === true && serverReply) {
          patch.content = serverReply
        }
        if (!current) return finishAll(messages)
        return finishAll(messages).map((m) =>
          m.id === current.id ? { ...m, ...patch } : m
        )
      }

      case 'error': {
        // 错误信息由调用方展示；同时终止 running 工具，避免一直转圈。
        return interruptAll(messages)
      }

      default:
        return messages
    }
  }

  return {
    reduce,
    setStreamingId: (id: string) => {
      streamingId = id
    },
    getStreamingId: () => streamingId,
    endStreaming: (messages) => interruptAll(messages),
  }
}
