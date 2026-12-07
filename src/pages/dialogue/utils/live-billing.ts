/**
 * 流式期间的实时积分估算。
 *
 * 后端 `start` 事件会下发本轮计费参数：
 * - `inputCost`：输入侧（系统提示词 + 历史 + 工具定义）的积分成本，首包前就能确定；
 * - `outputPrice`：每 1M 输出 token 的积分数。
 *
 * 生成过程中网关不返回 usage，只能按已流出的字符数估算输出 token。
 * 这里刻意与后端 `estimateTokens()` 保持同一套口径（中文 1.5 字符/token、
 * 其余 3.5 字符/token），否则前端显示的数字会和最终扣费差出量级。
 *
 * 估算值只用于「让用户看见消耗在涨」，`done` 事件里的 `points_consumed`
 * 才是真实扣费，一旦到达就以它为准。
 */
export interface LiveBilling {
  /** 实际参与计费的模型（可能与用户选择的模型不同） */
  model: string
  /** 预估输入 token（含系统提示词、历史、工具定义） */
  inputTokens: number
  /** 输入部分的积分成本（后端已算好，保留两位小数） */
  inputCost: number
  /** 每 1M 输出 token 的积分单价 */
  outputPrice: number
}

/** 与后端 estimateTokens 一致：中文按 1.5 字符/token，其余按 3.5 字符/token */
export function estimateTokens(text: string): number {
  if (!text) return 0
  const zh = text.match(/[\u4e00-\u9fff]/g)?.length ?? 0
  const other = Math.max(0, text.length - zh)
  return Math.ceil(zh / 1.5 + other / 3.5)
}

/**
 * 按已输出的 token 数算积分，保留两位小数。
 *
 * 与后端 PointsService::costFor 一致：不再向上取整到整数分。
 * 整数取整会让流式过程中每涨一个 token 就跳一整分，和最终扣费对不上。
 */
export function pointsForOutput(outputTokens: number, outputPrice: number): number {
  if (outputTokens <= 0 || outputPrice <= 0) return 0
  return roundPoints((outputTokens * outputPrice) / 1_000_000)
}

/** 积分统一保留两位小数 */
export function roundPoints(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

/** 单次估算：输入成本 + 已输出成本（结果保留两位小数） */
export function estimateLivePoints(
  billing: LiveBilling,
  outputTokens: number,
  basePoints = 0,
): number {
  return roundPoints(
    basePoints + billing.inputCost + pointsForOutput(outputTokens, billing.outputPrice),
  )
}

/** 从 SSE payload 里读出计费参数，字段不全时返回 null（老后端不认这个字段） */
export function readLiveBilling(payload: unknown): LiveBilling | null {
  const raw = (payload as { billing?: unknown } | null)?.billing
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const inputCost = Number(row.input_cost)
  const outputPrice = Number(row.output_price)
  if (!Number.isFinite(inputCost) || !Number.isFinite(outputPrice)) return null
  if (inputCost <= 0 && outputPrice <= 0) return null
  return {
    model: String(row.model ?? ''),
    inputTokens: Number(row.input_tokens) || 0,
    inputCost: Math.max(0, inputCost),
    outputPrice: Math.max(0, outputPrice),
  }
}
