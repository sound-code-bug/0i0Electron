import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 工具轮次有硬上限：多步任务允许连续执行，但必须防止模型在无进展时
 * 无限调用工具。达到上限后会回传结构化失败并要求模型收尾。
 *
 * 成本与死循环由这些阀门控制：
 * - MAX_IDENTICAL_TOOL_CALLS：完全相同的调用只允许 2 次；
 * - 连续 3 轮工具全部失败时自动收尾；
 * - 工具结果压缩。
 * 兜底硬上限：16 轮。
 */
/** 单次用户请求最多继续 8 个工具轮，避免搜索/读取循环无限拉长总耗时。 */
export const MAX_TOOL_ROUNDS = 8
export const MAX_IDENTICAL_TOOL_CALLS = 2

/** 单条工具结果回传模型时的字符上限（UI 仍保留完整内容） */
const MAX_TOOL_CONTENT_CHARS = 4000
const MAX_PAGE_TEXT_CHARS = 2200
const MAX_SNIPPET_CHARS = 200
const MAX_SEARCH_RESULTS = 5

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

export function repeatedToolCallResult(call: ToolCallLike): ToolResultPayload {
  const isSnapshot = call.name === 'browser_snapshot'
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments,
    content: JSON.stringify({
      ok: false,
      repeated: true,
      error: isSnapshot
        ? '同一页面状态下的重复快照已跳过。请直接使用上一条快照中的 editable/input 和按钮 index 执行 browser_type 或 browser_click。'
        : '检测到重复调用，本次已跳过。请改变参数或改用其他工具继续完成任务。',
      hint: '重复拦截不是能力限制，不要因此结束任务或声称客户端缺少点击、输入、登录能力。',
    }),
  }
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
