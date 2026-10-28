import { getConversationMessages, type ChatMessage } from '@/services/api/client-chat'
import { formatTime, parseTime } from '@/pages/dialogue/utils/format'
import type { MessageView } from '@/pages/dialogue/types'
import { describeToolCall } from '@/services/agent-tools'
import { isSingingRequest } from '@/services/local-voice'

/**
 * ChatPanel 历史消息加载逻辑。
 *
 * 直接按 uuid 拉取会话历史，不依赖会话列表接口，保证组件可独立在任意页面使用。
 */

/** 拉取指定会话历史消息 */
export interface HistoryPage {
  messages: ChatMessage[]
  hasMore: boolean
  nextBeforeId?: number | null
}

/** 拉取一页历史：不传 before_id 取最新一页，传入当前列表最旧 id 取更早一页 */
export async function fetchHistoryPage(
  uuid: string,
  beforeId?: number,
  limit = 20,
): Promise<HistoryPage> {
  // 会话 uuid 为空（新会话尚未创建）：不发请求，直接返回空历史
  if (!uuid) return { messages: [], hasMore: false, nextBeforeId: null }
  try {
    const res = await getConversationMessages(uuid, { limit, before_id: beforeId })
    return {
      messages: res.data.messages ?? [],
      hasMore: Boolean(res.data.has_more),
      nextBeforeId: res.data.next_before_id ?? null,
    }
  } catch (err) {
    // 新会话 uuid 尚未在后端创建 → 无历史，返回空数组静默处理
    const status = (err as { response?: { status?: number } })?.response?.status
    if (status === 404) return { messages: [], hasMore: false, nextBeforeId: null }
    throw err
  }
}

/** 拉取最新一页历史（兼容旧调用方） */
export async function fetchHistory(uuid: string): Promise<ChatMessage[]> {
  const page = await fetchHistoryPage(uuid)
  return page.messages
}

/** 后端历史消息 → 本地视图 */
export function toViews(list: ChatMessage[]): MessageView[] {
  let previousUserPrompt = ''
  return (list ?? []).flatMap((m, index) => {
    if (m.role === 'user') {
      previousUserPrompt = m.content
    }
    const base = {
      time: formatTime(m.created_at),
      timestamp: typeof m.ts === 'number' ? m.ts : parseTime(m.created_at),
      reasoning: m.reasoning_content ?? undefined,
      totalTokens: m.total_tokens ?? undefined,
      pointsConsumed: m.points_consumed ?? undefined,
      tools: (m.tools ?? []).map((tool) => ({
        id: tool.id,
        name: tool.name,
        args: tool.arguments,
        label: describeToolCall(tool.name, tool.arguments),
        status: tool.status === 'error' ? ('error' as const) : ('done' as const),
        result: tool.result,
      })),
      imageUrl: m.image_url ?? undefined,
      messageIndex: index,
    }

    if (m.msg_type === 'story' && m.metadata) {
      const items: MessageView[] = []
      const narration = String(m.metadata.narration ?? '').trim()
      if (narration) {
        items.push({
          id: `${m.id}-narration`,
          role: 'narration',
          content: narration,
          ...base,
        })
      }
      ;(m.metadata.dialogue ?? []).forEach((dialogue, dialogueIndex) => {
        const speaker = String(dialogue.speaker ?? '').trim()
        const content = String(dialogue.content ?? '').trim()
        if (!content) return
        items.push({
          id: `${m.id}-dialogue-${dialogueIndex}`,
          role: 'assistant',
          content,
          speakerName: speaker || '角色',
          ...base,
        })
      })
      if (items.length > 0) return items
    }

    return [{
      id: String(m.id),
      role:
        m.msg_type === 'narration'
          ? ('narration' as const)
          : m.role === 'user'
            ? ('user' as const)
            : ('assistant' as const),
      content: m.content,
      voiceMode:
        m.role !== 'user' && previousUserPrompt
          ? isSingingRequest(previousUserPrompt)
            ? ('singing' as const)
            : ('speech' as const)
          : undefined,
      ...base,
    }]
  })
}
