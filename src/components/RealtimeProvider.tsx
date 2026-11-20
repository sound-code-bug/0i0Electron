import { useEffect, type ReactNode } from 'react'

import { realtimeClient, type RealtimeEvent } from '@/services/realtime'
import { useAuthStore } from '@/stores/authStore'
import { useNotificationStore } from '@/stores/notificationStore'
import { showLocalMessageNotification } from '@/services/notification'
import { claimNotificationDelivery } from '@/utils/notification-delivery'

interface RealtimeProviderProps {
  children: ReactNode
}

export function RealtimeProvider({ children }: RealtimeProviderProps) {
  const user = useAuthStore((state) => state.user)

  useEffect(() => {
    if (!user) {
      realtimeClient.disconnect()
      return
    }

    realtimeClient.connect()
    return () => realtimeClient.disconnect()
  }, [user])

  useEffect(() => {
    return realtimeClient.subscribe((event: RealtimeEvent) => {
      if (event.event?.startsWith('notification.')) {
        void useNotificationStore.getState().fetchNotifications()
        void useNotificationStore.getState().fetchUnreadCount()
      }
      if (event.event === 'notification.created') {
        const notification = (
          event.data as {
            notification?: Record<string, unknown>
          }
        )?.notification
        const title =
          typeof notification?.title === 'string'
            ? notification.title
            : ''
        const notificationId =
          typeof notification?.id === 'number'
            ? String(notification.id)
            : typeof notification?.id === 'string'
              ? notification.id
              : ''
        if (
          title.startsWith('定时任务：') &&
          claimNotificationDelivery(notificationId)
        ) {
          void showLocalMessageNotification({
            title,
            body:
              typeof notification?.desc === 'string'
                ? notification.desc
                : '',
            source: '定时任务',
            route:
              typeof notification?.route === 'string'
                ? notification.route
                : '/dialogue',
            conversationId:
              typeof notification?.conversation_uuid === 'string'
                ? notification.conversation_uuid
                : undefined,
            agentId:
              typeof notification?.agent_id === 'number'
                ? notification.agent_id
                : undefined,
          })
        }
      }

      window.dispatchEvent(
        new CustomEvent('app-realtime-event', {
          detail: event,
        }),
      )
    })
  }, [])

  return children
}
