import { useEffect } from 'react'
import { getClientToken } from '@/services/api'
import { getNotifications } from '@/services/api/client-notifications'
import { showLocalMessageNotification } from '@/services/notification'
import { useNotificationStore } from '@/stores/notificationStore'
import {
  getActiveConversationUuid,
} from '@/utils/active-conversation'
import { claimNotificationDelivery } from '@/utils/notification-delivery'
import { attachUrl } from '@/utils/attach'

const POLL_INTERVAL_MS = 10_000

/**
 * 无 WebSocket 时的通知兜底。
 *
 * 服务端定时任务会先写 ClientNotification，再尝试 WebSocket 推送；
 * 当 WebSocket 不可用时，这里轮询通知表并在任务触发时立即提示用户。
 */
export default function NotificationPump() {
  useEffect(() => {
    let disposed = false
    let initialized = useNotificationStore.getState().loaded
    let polling = false

    const tick = async () => {
      if (disposed || polling || !getClientToken()) return
      polling = true
      try {
        const response = await getNotifications(20)
        if (disposed || response.status !== 200 || !response.data?.list) return
        const list = response.data.list
        let sawNewMessage = false

        for (const item of list) {
          const id = String(item.id)
          if (!initialized) {
            claimNotificationDelivery(id)
            continue
          }
          if (item.read || !['dialogue', 'agent'].includes(item.type)) continue
          if (!claimNotificationDelivery(id)) continue

          sawNewMessage = true
          const focused = document.hasFocus()
          const watchingSameConversation =
            focused &&
            Boolean(item.conversation_uuid) &&
            getActiveConversationUuid() === item.conversation_uuid
          if (watchingSameConversation) continue

          void showLocalMessageNotification(
            {
              title: item.title,
              body: item.desc,
              source: '模型主动消息',
              route: item.route || '/dialogue',
              conversationId: item.conversation_uuid || undefined,
              agentId: item.agent_id || undefined,
              icon: item.agent_icon ? attachUrl(item.agent_icon) : undefined,
            },
            {
              force: true,
              inAppOnly: focused,
              alsoInApp: !focused,
              persistent: true,
            },
          )
        }

        initialized = true
        if (sawNewMessage) {
          void useNotificationStore.getState().fetchNotifications()
        }
      } catch {
        // 网络异常时下个周期重试。
      } finally {
        polling = false
      }
    }

    void tick()
    const timer = window.setInterval(() => void tick(), POLL_INTERVAL_MS)
    const onFocus = () => void tick()
    window.addEventListener('focus', onFocus)
    return () => {
      disposed = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  return null
}
