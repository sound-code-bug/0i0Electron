import { useCallback, useEffect, useRef, useState } from 'react'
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

  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    generation.current++
    setEnabled(false)
    setNextHeartbeatAt(null)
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
  }, [conversationId, revision])

  const toggle = useCallback(
    async (nextEnabled: boolean): Promise<boolean> => {
      if (!conversationId || loading) return false
      setLoading(true)
      const request = generation.current
      setEnabled(nextEnabled)
      try {
        const response = await toggleCurrent(conversationId, nextEnabled)
        if (request !== generation.current) return false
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
        if (request !== generation.current) return false
        setEnabled(!nextEnabled)
        toast.error(
          error instanceof Error ? error.message : '保存主动消息设置失败',
        )
        return false
      } finally {
        if (request === generation.current) setLoading(false)
      }
    },
    [conversationId, loading],
  )

  return { enabled, loading, nextHeartbeatAt, toggle, refresh }
}
