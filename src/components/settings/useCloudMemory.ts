import { useCallback, useEffect, useState } from 'react'
import {
  clearAgentMemories,
  getAgentMemories,
  getCharacterMemories,
} from '@/services/api/client-settings'

/**
 * 云端记忆，其实是两套：
 * - agent_memories：每轮对话后提炼的长期记忆（记忆星图里的「框架记忆」）
 * - character_memories：角色经历记忆，由虚拟生命心跳/漫游写入
 *
 * 清空接口（DELETE /client/agent-memories）现在会把两套一起清，
 * 所以这里的条数也要合并展示，否则用户会觉得"显示 0 条却清掉几百条"。
 */
export function useCloudMemory() {
  const [total, setTotal] = useState(0)
  const [characterTotal, setCharacterTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    setBusy(true)
    try {
      const [memoryRes, characterRes] = await Promise.all([
        getAgentMemories({ page: 1, pageSize: 1 }),
        getCharacterMemories({ page: 1, pageSize: 1 }),
      ])
      if (memoryRes.status === 200 && memoryRes.data) {
        setTotal(Number(memoryRes.data.total ?? memoryRes.data.items?.length ?? 0))
      }
      if (characterRes.status === 200 && characterRes.data) {
        setCharacterTotal(Number(characterRes.data.total ?? 0))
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
      setCharacterTotal(0)
    } finally {
      setBusy(false)
    }
  }, [])

  return { total, characterTotal, loaded, busy, reload, clearAll }
}
