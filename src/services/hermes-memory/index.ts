/**
 * Hermes 记忆系统 — 公开 API。
 *
 * 使用方式：
 * ```ts
 * import { hermesMemory } from '@/services/hermes-memory'
 *
 * // 加载所有记忆
 * const facts = await hermesMemory.load()
 *
 * // 从对话提炼事实
 * const result = await hermesMemory.learn('用户：我喜欢吃火锅...', conversationUuid)
 * console.log(result.added)  // 新增的事实
 * console.log(result.merged) // 合并到已有的事实
 *
 * // 管理操作
 * await hermesMemory.remove(factId)
 * await hermesMemory.clearAll()
 * await hermesMemory.deduplicate()
 * ```
 */

import { hermesStorage } from './storage'
import { configureLearnQueue } from './queue'

export { hermesEngine, HermesEngine, isSameFact } from './engine'
export { hermesStorage } from './storage'
export { enqueueLearn, learnQueueStats, configureLearnQueue } from './queue'
export type { HermesFact, FactCategory, ExtractionResult, HermesSnapshot } from './types'
export { FACT_CATEGORY_META } from './types'

/**
 * 一站式记忆操作对象。
 */
export const hermesMemory = {
  /** 加载所有记忆事实 */
  load: () => hermesStorage.load(),
  /** 从文本中学习并保存 */
  learn: (text: string, sourceUuid?: string) => hermesStorage.processAndSave(text, sourceUuid),
  /** 删除单条事实 */
  remove: (factId: string) => hermesStorage.remove(factId),
  /** 手动添加事实 */
  add: (content: string, category?: string) => hermesStorage.add(content, category),
  /** 清空所有记忆 */
  clearAll: () => hermesStorage.clearAll(),
  /** 去重合并 */
  deduplicate: () => hermesStorage.deduplicate(),
  /** 统计信息 */
  stats: () => hermesStorage.stats(),
  /** 从服务器同步 */
  pullFromServer: () => hermesStorage.pullFromServer(),
}

// 把队列的实际提炼动作接到存储层：queue.ts 不直接 import storage，避免循环依赖
configureLearnQueue((job) => hermesStorage.processAndSave(job.text, job.sourceUuid))
