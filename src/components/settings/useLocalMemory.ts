import { useCallback, useEffect, useState } from 'react'

/**
 * 本地记忆（Obsidian / Basic Memory 兼容的 Markdown 记忆库）。
 *
 * 存在本机 vault（默认「文档/0i0-memory」），由主进程读写：
 * - 统计：list() 后取长度；
 * - 清空：删除 vault 内全部记忆笔记并重建索引，不可恢复。
 *
 * 在没有主进程能力的环境（纯浏览器 / 旧版客户端）里 available=false，
 * 面板只展示说明，不提供清空按钮。
 */
export function useLocalMemory() {
  const [total, setTotal] = useState(0)
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api) {
      setLoaded(true)
      return
    }
    setAvailable(true)
    setBusy(true)
    try {
      const res = await api.list()
      if (res.ok) setTotal(res.data.length)
    } catch {
      // 读取失败时保留当前统计，页面仍可操作
    } finally {
      setLoaded(true)
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  /** 清空本地记忆库；失败时抛给调用方提示 */
  const clearAll = useCallback(async () => {
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api?.clear) {
      throw new Error('当前客户端不支持清空本地记忆')
    }
    setBusy(true)
    try {
      const res = await api.clear()
      if (!res.ok) {
        throw new Error(res.error || '清空失败')
      }
      setTotal(0)
      return res.data.removed
    } finally {
      setBusy(false)
    }
  }, [])

  return { total, available, loaded, busy, reload, clearAll }
}
