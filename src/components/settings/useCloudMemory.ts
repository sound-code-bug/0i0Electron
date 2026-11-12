import { useCallback, useEffect, useState } from 'react'
import { clearAgentMemories, getAgentMemories } from '@/services/api/client-settings'

/**
 * 云端记忆（后端 agent_memories，也就是「记忆星图」里的框架记忆）。
 *
 * 只在云端读写，不在本地落盘：
 * - 统计：只取一页 1 条，用 total 作为条数，避免为了一个数字拉全量；
 * - 清空：删除当前用户全部角色的云端记忆，不可恢复。
 */
export function useCloudMemory() {
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    setBusy(true)
    try {
      const res = await getAgentMemories({ page: 1, pageSize: 1 })
      if (res.status === 200 && res.data) {
        setTotal(Number(res.data.total ?? res.data.items?.length ?? 0))
      }
    } catch {
      // 未登录 / 网络异常：保留当前统计，页面仍可操作
    } finally {
      setLoaded(true)
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  /** 清空云端全部记忆；失败时抛给调用方提示 */
  const clearAll = useCallback(async () => {
    setBusy(true)
    try {
      await clearAgentMemories()
      setTotal(0)
    } finally {
      setBusy(false)
    }
  }, [])

  return { total, loaded, busy, reload, clearAll }
}
