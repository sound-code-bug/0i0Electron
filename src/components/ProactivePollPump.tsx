import { useEffect, useRef } from 'react'
import {
  ackBatchProactive,
  pollProactive,
} from '@/services/api/client-proactive'
import { getClientToken } from '@/services/api'
import { sendMessageNotification } from '@/services/notification'
import { useNotificationStore } from '@/stores/notificationStore'
import { attachUrl } from '@/utils/attach'
import { urlToDataUrl } from '@/utils/image-reference'
import {
  getActiveConversationUuid,
  setActiveConversationUuid,
} from '@/utils/active-conversation'

export { getActiveConversationUuid, setActiveConversationUuid } from '@/utils/active-conversation'

/**
 * 只有「刚发生」的主动消息才弹提示。
 * 断网/关机期间攒下的旧消息，重连轮询到时不打扰用户；
 * 消息本身在消息中心和会话里都还在，用户打开就能看到。
 */
const NOTIFY_MAX_AGE_MS = 30 * 60_000

/**
 * 全局主动消息轮询泵（独立于对话页面，挂在 MainLayout 内）。
 * - 每 15 秒拉取一次全局待推送消息，用户在任意页面都能及时收到主动消息
 * - 收到消息后确认（ack）移出队列，再通过 CustomEvent('proactive-message') 广播：
 *   - useConversations 监听 → 刷新会话列表未读数
 *   - 对话页 useProactiveMessages 监听 → 自动追加到当前会话消息列表
 * - 通知提示：窗口未聚焦（失焦/最小化）或用户不在该会话时，发系统通知/应用内弹窗
 */
export function ProactivePollPump() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const beforeId = useRef<number | undefined>(undefined)
  const pollingRef = useRef(false)
  const disposedRef = useRef(false)
  /** 已广播的消息 ID 集合（跨轮次去重，避免重复刷新列表） */
  const receivedIdsRef = useRef(new Set<string>())

  useEffect(() => {
    const doPoll = async () => {
      // 未登录时不轮询主动消息，登录后由本定时器继续拉取
      if (disposedRef.current) return
      if (!getClientToken()) {
        if (!disposedRef.current) {
          timerRef.current = setTimeout(() => void doPoll(), 15_000)
        }
        return
      }
      if (pollingRef.current) return
      pollingRef.current = true
      try {
        const res = await pollProactive(undefined, beforeId.current)
        if (res.status !== 200) return
        const msg = res.data?.message
        beforeId.current = msg?.id ? Number(msg.id) : undefined
        if (!msg?.id || !msg?.content || disposedRef.current) return

        // 去重：已处理过的消息不再重复广播（消息仅在用户进入对应会话时由
        // ChatPanel 调用 ackBatchProactive 清零，此后后端不再返回该消息）
        const msgId = String(msg.id)
        if (receivedIdsRef.current.has(msgId)) return
        receivedIdsRef.current.add(msgId)

        // 通知图标：角色照片转 dataURL（原生系统通知无法直接加载相对路径/后端 URL）
        const agentIconUrl = msg.agent_icon ? attachUrl(msg.agent_icon) : ''
        let iconDataUrl: string | undefined
        if (agentIconUrl) {
          try {
            iconDataUrl = await urlToDataUrl(agentIconUrl)
          } catch {
            iconDataUrl = undefined
          }
        }

        // 通知判断：正在查看该会话（窗口聚焦 + 激活会话匹配）时不打扰。
        // 注意用 document.hasFocus()（窗口失焦即通知），而非 visibilityState（失焦仍为 visible）
        const watching =
          document.hasFocus() && !!msg.conversation_uuid && msg.conversation_uuid === getActiveConversationUuid()
        // 时间取消息本身的落库时间，不是轮询到的时间
        const messageTime =
          typeof msg.time === 'number' && msg.time > 0 ? msg.time : Date.now()
        const isFresh = Date.now() - messageTime <= NOTIFY_MAX_AGE_MS
        if (!watching && isFresh) {
          void sendMessageNotification(
            {
              title: `${msg.agent_name || 'AI 主动消息'}${msg.mood ? ` · ${msg.mood}` : ''}`,
              body: msg.content,
              source: msg.story_name || '主动对话',
              icon: iconDataUrl,
              route: '/dialogue',
              conversationId: msg.conversation_uuid,
              agentId: msg.agent_id,
              time: messageTime,
            },
            // 后端在生成主动消息时已经写过一条通知，这里不能再写第二条
            { persist: false },
          )
        }

        // 广播给列表刷新 / 对话页追加
        window.dispatchEvent(
          new CustomEvent('proactive-message', {
            detail: {
              // 聊天消息已落库时使用其 ID，和历史接口消息 ID 保持一致，避免刷新后重复显示。
              id: msg.chat_message_id ?? msg.id,
              content: msg.content,
              conversationUuid: msg.conversation_uuid,
              agentId: msg.agent_id,
              agentName: msg.agent_name,
              agentIcon: msg.agent_icon,
              mood: msg.mood,
              storyName: msg.story_name,
              triggerType: msg.trigger_type,
              pointsConsumed: msg.points_consumed,
              remainingPoints: msg.remaining_points,
            },
          }),
        )

        // 用户正在查看同一会话时立即读掉 active 队列，并同步通知中心。
        // 非激活会话保持未读，等待用户进入对应角色窗口后再 ack。
        if (watching && msg.conversation_uuid) {
          useNotificationStore
            .getState()
            .markConversationRead(msg.conversation_uuid)
          void ackBatchProactive(msg.conversation_uuid).catch(() => {})
        }
      } catch {
        // 全局 poll 静默失败
      } finally {
        pollingRef.current = false
        // 使用递归定时器：必须等上一次请求结束再等待 15 秒。
        // 固定 setInterval 在慢网络下会堆积并发请求，并连续触发超时提示。
        if (!disposedRef.current) {
          timerRef.current = setTimeout(() => void doPoll(), 15_000)
        }
      }
    }

    disposedRef.current = false
    // 启动后立即跑一次，之后串行轮询。
    void doPoll()

    return () => {
      disposedRef.current = true
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  return null
}
