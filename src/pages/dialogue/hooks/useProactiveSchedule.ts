import { useCallback, useEffect, useState } from 'react'
import { message as toast } from '@/components/ui/message'
import {
  getProactiveStatus,
  toggleCurrent,
} from '@/services/api/client-proactive'

/** 当前角色会话的心跳主动消息开关。 */
export function useProactiveSchedule(conversationId: string) {
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)
  const [nextHeartbeatAt, setNextHeartbeatAt] = useState<string | null>(null)

  useEffect(() => {
    if (!conversationId) {
      setEnabled(false)
      setLoading(false)
      setNextHeartbeatAt(null)
      return
    }

    let active = true
    setLoading(true)
    void getProactiveStatus(conversationId)
      .then((response) => {
        if (!active || response.status !== 200) return
        setEnabled(Boolean(response.data?.current_enabled))
        setNextHeartbeatAt(response.data?.next_heartbeat_at ?? null)
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [conversationId])

  const toggle = useCallback(
    async (nextEnabled: boolean): Promise<boolean> => {
      if (!conversationId || loading) return false
      setLoading(true)
      setEnabled(nextEnabled)
      try {
        const response = await toggleCurrent(conversationId, nextEnabled)
        if (response.status !== 200) {
          throw new Error(response.info || '保存主动消息设置失败')
        }
        setEnabled(Boolean(response.data?.current_enabled))
        setNextHeartbeatAt(response.data?.next_heartbeat_at ?? null)
        toast.success(
          nextEnabled
            ? '已开启心跳主动消息，角色会按心情择机联系你'
            : '已关闭心跳主动消息',
        )
        return true
      } catch (error) {
        setEnabled(!nextEnabled)
        toast.error(
          error instanceof Error ? error.message : '保存主动消息设置失败',
        )
        return false
      } finally {
        setLoading(false)
      }
    },
    [conversationId, loading],
  )

  return { enabled, loading, nextHeartbeatAt, toggle }
}
