import { useEffect, type ReactNode } from 'react'

import { realtimeClient, type RealtimeEvent } from '@/services/realtime'
import { useAuthStore } from '@/stores/authStore'
import { useNotificationStore } from '@/stores/notificationStore'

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

      window.dispatchEvent(
        new CustomEvent('app-realtime-event', {
          detail: event,
        }),
      )
    })
  }, [])

  return children
}
