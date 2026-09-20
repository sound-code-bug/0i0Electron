/**
 * Hermes 记忆 React Hook。
 *
 * 集成到 ChatPanel 的 onTurnComplete 回调中，
 * 每轮对话完成后自动从用户消息 + AI 回复中提炼事实。
 */

import { useCallback, useState } from 'react'
import { hermesMemory } from '@/services/hermes-memory'
import type { HermesFact, ExtractionResult } from '@/services/hermes-memory'

interface UseHermesMemoryOptions {
  /** 当前对话 UUID（用于溯源） */
  conversationUuid?: string
  /** 是否启用自动学习（默认 true） */
  enabled?: boolean
}

interface UseHermesMemoryReturn {
  /** 已加载的事实列表 */
  facts: HermesFact[]
  /** 是否正在加载 */
  loading: boolean
  /** 最近一次提取结果 */
  lastResult: ExtractionResult | null
  /** 从用户消息 + AI 回复中学习 */
  learn: (userMessage: string, aiResponse: string) => Promise<void>
  /** 删除事实 */
  remove: (factId: string) => Promise<void>
  /** 清空所有 */
  clearAll: () => Promise<void>
  /** 手动去重 */
  deduplicate: () => Promise<{ merged: number; removed: number }>
  /** 重新加载 */
  reload: () => Promise<void>
}

export function useHermesMemory({
  conversationUuid,
  enabled = true,
}: UseHermesMemoryOptions = {}): UseHermesMemoryReturn {
  const [facts, setFacts] = useState<HermesFact[]>([])
  const [loading, setLoading] = useState(false)
  const [lastResult, setLastResult] = useState<ExtractionResult | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const all = await hermesMemory.load()
      setFacts(all)
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [])

  /** 从用户消息和 AI 回复中提炼事实 */
  const learn = useCallback(async (userMessage: string, aiResponse: string) => {
    if (!enabled) return
    // 合并用户消息和 AI 回复作为提取源
    const text = `用户：${userMessage}\nAI：${aiResponse}`
    const result = await hermesMemory.learn(text, conversationUuid)
    setLastResult(result)
  }, [enabled, conversationUuid])

  const remove = useCallback(async (factId: string) => {
    await hermesMemory.remove(factId)
    await load()
  }, [load])

  const clearAll = useCallback(async () => {
    await hermesMemory.clearAll()
    await load()
  }, [load])

  const deduplicate = useCallback(async () => {
    const result = await hermesMemory.deduplicate()
    await load()
    return result
  }, [load])

  return {
    facts,
    loading,
    lastResult,
    learn,
    remove,
    clearAll,
    deduplicate,
    reload: load,
  }
}
