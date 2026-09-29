import { useCallback, useEffect, useState } from 'react'
import {
  clearAgentMemories,
  deleteAgentMemory,
  getAgentMemories,
  type AgentMemoryItem,
} from '@/services/api/client-settings'

/**
 * 角色长期记忆（后端 agent_memories）：只读 + 删除。
 *
 * 这些记忆由每轮对话自动提炼，删除后不再参与后续对话；
 * 不支持在客户端手工新增（新增一律由模型提炼产生）。
 */
export function useLongTermMemory() {
  const [items, setItems] = useState<AgentMemoryItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [clearing, setClearing] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getAgentMemories({ pageSize: 200 })
      if (res.status === 200 && res.data) {
        setItems(res.data.items ?? [])
        setTotal(res.data.total ?? 0)
      }
    } catch {
      // 未登录 / 网络异常：保留当前列表
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteAgentMemory(id)
      } catch {
        // 删除失败也刷新一次，避免界面与后端不一致
      }
      await reload()
    },
    [reload],
  )

  const clearAll = useCallback(async () => {
    setClearing(true)
    try {
      await clearAgentMemories()
    } catch {
      // 静默：失败时下方 reload 会还原真实状态
    } finally {
      setClearing(false)
    }
    await reload()
  }, [reload])

  return { items, total, loading, clearing, reload, remove, clearAll }
}
