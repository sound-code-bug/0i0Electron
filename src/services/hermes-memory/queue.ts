/**
 * Hermes 记忆后台写入队列。
 *
 * learn() 曾经内联挂在 onSendComplete 的 await 链上：/client/extract-facts
 * 慢或失败时直接拖住对话收尾。这里改成独立串行队列：
 * - 入队立即返回，对话链路零等待；
 * - 单 worker 串行执行，第 N 轮先于第 N+1 轮落盘，去重合并不受并发乱序影响；
 * - 连续失败按指数退避跳过（1s -> 2s -> 4s ... 上限 60s），一次成功即复位；
 * - 队列深度封顶，极端情况下丢最老的，绝不无界增长。
 */

import type { ExtractionResult } from './types'
import { consumeExtractionFailure } from './engine'

export interface LearnJob {
  text: string
  sourceUuid?: string
}

const MAX_QUEUE_DEPTH = 20
const MAX_BACKOFF_MS = 60_000

type ProcessFn = (job: LearnJob) => Promise<ExtractionResult>

let processFn: ProcessFn | null = null
let queue: LearnJob[] = []
let running = false
let consecutiveFailures = 0
let drainTimer: ReturnType<typeof setTimeout> | null = null

/** 注入实际的提炼函数（storage.processAndSave），避免循环依赖。 */
export function configureLearnQueue(fn: ProcessFn): void {
  processFn = fn
}

function currentBackoffMs(): number {
  return Math.min(1000 * 2 ** consecutiveFailures, MAX_BACKOFF_MS)
}

function scheduleNext(delayMs: number): void {
  if (drainTimer) clearTimeout(drainTimer)
  drainTimer = setTimeout(() => {
    drainTimer = null
    void drain()
  }, delayMs)
}

async function drain(): Promise<void> {
  if (running || !processFn) return
  const job = queue.shift()
  if (!job) return

  running = true
  let failed = false
  try {
    await processFn(job)
    // processFn 不抛异常：后端故障被 llmExtractFacts 吞掉后返回空结果。
    // 退避信号来自 consumeExtractionFailure（模块级失败标记）。
    failed = consumeExtractionFailure()
    if (failed) {
      consecutiveFailures += 1
      console.warn('[Hermes] 后台学习：后端提取失败，退避', currentBackoffMs(), 'ms')
    } else {
      consecutiveFailures = 0
    }
  } catch (error) {
    // processFn 自身抛错（localStorage 满、JSON 解析异常等）：不重试本轮，
    // 只按退避放慢后续节奏，防止后端故障时队列被请求塞满。
    failed = true
    consecutiveFailures += 1
    console.warn('[Hermes] 后台学习失败，退避', currentBackoffMs(), 'ms:', error)
  } finally {
    running = false
  }

  // 成功后立刻继续处理下一条；失败后按退避等待
  if (queue.length > 0) {
    scheduleNext(failed ? currentBackoffMs() : 0)
  }
}

/**
 * 入队一轮对话的提炼任务。立即返回，不抛异常。
 * 写入门禁：过短的轮次不值得调一次 LLM 提炼接口。
 */
export function enqueueLearn(text: string, sourceUuid?: string): boolean {
  // 门禁：太短的轮次（"好的""谢谢"）不值得调一次提炼接口
  if (!text || text.trim().length < 24) return false

  // 队列满：丢最老的（早期轮次价值随时间递减，最新一轮上下文最完整）
  if (queue.length >= MAX_QUEUE_DEPTH) queue.shift()
  queue.push({ text, sourceUuid })

  // 无退避或退避已到点：立刻开始；否则保留现有定时器
  if (!running && consecutiveFailures === 0) {
    void drain()
  } else if (!running && !drainTimer && consecutiveFailures > 0) {
    scheduleNext(currentBackoffMs())
  }
  return true
}

/** 当前队列状态（调试 / 设置面板展示用） */
export function learnQueueStats(): { depth: number; failures: number; running: boolean } {
  return { depth: queue.length, failures: consecutiveFailures, running }
}
