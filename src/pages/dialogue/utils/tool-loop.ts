import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 工具循环的公共工具。
 *
 * 工具循环不设任何轮次 / 调用次数上限：多步任务（联网研究 / 桌面控制）
 * 可以一直推进，直到模型主动给出最终答复。这里只保留工具结果压缩，
 * 避免把整页正文原样塞回下一轮。
 */

/** 单条工具结果回传模型时的字符上限（UI 仍保留完整内容） */
const MAX_TOOL_CONTENT_CHARS = 4000
const MAX_PAGE_TEXT_CHARS = 2200
const MAX_SNIPPET_CHARS = 200
const MAX_SEARCH_RESULTS = 5

/**
 * 一轮内所有工具结果回传模型时的总字符上限。
 *
 * 单条已经有 4000 字上限，但一轮里连调五个工具就是两万字：读三个文件、
 * 跑两条命令，每个都在单条上限附近，累加后直接顶到模型上下文上限，
 * 后面的请求就会 400。Hermes 的三层溢出防护里第三层就是按轮次总和封顶，
 * 这里补上。取 8000 是因为后端给历史留的预算约 7000 字，对齐即可，
 * 再大就会挤掉真正的对话内容。
 */
const MAX_ROUND_TOOL_CHARS = 8000

/** 超预算时，整条结果被省略后留下的占位（保留 tool_call_id / name 以维持配对） */
const ROUND_OMITTED_PLACEHOLDER = JSON.stringify({
  ok: false,
  error: '本轮工具结果过多，较早的这一条已省略；需要时重新调用即可',
})

function truncateText(value: string, limit: number): string {
  if (value.length <= limit) return value
  return `${value.slice(0, limit)}\n…（内容过长已截断，共 ${value.length} 字）`
}

/**
 * 压缩工具结果后再回传给模型。
 *
 * 工具结果会进入后续每一轮请求的上下文：网页正文动辄上万字，
 * 原样回传会让下一轮 input token 直接翻几倍。这里只保留模型做判断
 * 真正需要的信息（标题 / 链接 / 摘要 / 正文前段）。
 */
export function compactToolResultContent(content: string): string {
  const raw = String(content ?? '')
  if (!raw) return raw

  try {
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') {
      return truncateText(raw, MAX_TOOL_CONTENT_CHARS)
    }

    const record = data as Record<string, unknown>
    if (typeof record.text === 'string') {
      record.text = truncateText(record.text, MAX_PAGE_TEXT_CHARS)
    }
    if (typeof record.content === 'string') {
      record.content = truncateText(record.content, MAX_TOOL_CONTENT_CHARS)
    }
    if (typeof record.html === 'string') {
      record.html = truncateText(record.html, 800)
    }
    if (Array.isArray(record.results)) {
      record.results = record.results.slice(0, MAX_SEARCH_RESULTS).map((item) => {
        if (!item || typeof item !== 'object') return item
        const row = item as Record<string, unknown>
        if (typeof row.snippet === 'string') {
          row.snippet = truncateText(row.snippet, MAX_SNIPPET_CHARS)
        }
        if (typeof row.content === 'string') {
          row.content = truncateText(row.content, MAX_SNIPPET_CHARS)
        }
        return row
      })
    }
    if (Array.isArray(record.items)) {
      record.items = record.items.slice(0, 20)
    }

    return JSON.stringify(record)
  } catch {
    return truncateText(raw, MAX_TOOL_CONTENT_CHARS)
  }
}

interface ToolCallLike {
  tool_call_id: string
  name: string
  arguments: string
}

/**
 * 轮次聚合预算：把一轮内所有工具结果的总字符数压到上限以内。
 *
 * 从最新的一条往前分配预算，最新的完整保留（模型下一步最可能用它），
 * 越早的结果越先被削减，预算用尽后整条换成占位。只改 content，
 * tool_call_id / name / arguments 一律不动，否则下一轮的 tool_call 会失去配对。
 *
 * 之所以不直接删消息：一条 tool 结果必须跟着它的 tool_call 一起存在，
 * 少一条上游就 400。所以这里保留条目、只缩内容。
 */
export function applyToolRoundBudget(
  results: readonly ToolResultPayload[],
  budgetChars: number = MAX_ROUND_TOOL_CHARS,
): ToolResultPayload[] {
  if (results.length === 0) return []
  const total = results.reduce(
    (sum, result) => sum + String(result.content ?? '').length,
    0,
  )
  if (total <= budgetChars) return [...results]

  const out: ToolResultPayload[] = results.map((result) => ({ ...result }))
  let remaining = budgetChars

  for (let index = out.length - 1; index >= 0; index -= 1) {
    const content = String(out[index].content ?? '')
    if (remaining <= 0) {
      out[index] = { ...out[index], content: ROUND_OMITTED_PLACEHOLDER }
      continue
    }
    if (content.length > remaining) {
      // 预算还剩一点：截到剩余额度，保留原文可读，不把 JSON 拦腰截成不可解析
      out[index] = {
        ...out[index],
        content: truncateText(content, remaining),
      }
      remaining = 0
      continue
    }
    remaining -= content.length
  }

  return out
}


function normalizeArguments(value: string): string {
  const raw = value.trim() || '{}'
  try {
    return JSON.stringify(JSON.parse(raw))
  } catch {
    return raw
  }
}

export function toolCallSignature(call: Pick<ToolCallLike, 'name' | 'arguments'>): string {
  return `${call.name}\u0000${normalizeArguments(call.arguments)}`
}

/**
 * 工具轮屏障：返回前保证每个 pending tool_call 都有一条结果。
 *
 * 正常情况下执行器已经逐个产出结果；这里专门兜住执行器异常、旧工具
 * 没有分派实现等边界。缺少结果的调用会得到结构化失败，避免发起下一轮
 * 请求后上一轮仍停留在 pending_tool_calls=true。
 */
export function completePendingToolResults(
  pendingCalls: readonly ToolCallLike[],
  results: readonly ToolResultPayload[],
): ToolResultPayload[] {
  const completed = [...results];
  const resultIds = new Set(completed.map((item) => item.tool_call_id))

  for (const call of pendingCalls) {
    if (resultIds.has(call.tool_call_id)) continue
    completed.push({
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments,
      content: JSON.stringify({
        ok: false,
        error: '工具执行未生成结果，已结束本工具轮',
      }),
    })
    resultIds.add(call.tool_call_id)
  }

  return completed
}
