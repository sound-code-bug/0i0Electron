import { useCallback, useEffect, useState } from 'react'
import { message as toast } from '@/components/ui/message'
import {
  getProactiveStatus,
  toggleCurrent,
} from '@/services/api/client-proactive'

/** 当前角色会话的定时主动消息开关。 */
export function useProactiveSchedule(conversationId: string) {
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!conversationId) {
      setEnabled(false)
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    void getProactiveStatus(conversationId)
      .then((response) => {
        if (!active || response.status !== 200) return
        setEnabled(Boolean(response.data?.current_enabled))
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
    async (nextEnabled: boolean) => {
      if (!conversationId || loading) return
      setLoading(true)
      setEnabled(nextEnabled)
      try {
        const response = await toggleCurrent(conversationId, nextEnabled)
        if (response.status !== 200) {
          throw new Error(response.info || '保存主动消息设置失败')
        }
        setEnabled(Boolean(response.data?.current_enabled))
      } catch (error) {
        setEnabled(!nextEnabled)
        toast.error(
          error instanceof Error ? error.message : '保存主动消息设置失败',
        )
      } finally {
        setLoading(false)
      }
    },
    [conversationId, loading],
  )

  return { enabled, loading, toggle }
}
