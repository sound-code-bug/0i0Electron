import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 一次用户消息最多连续执行多少轮工具。
 *
 * 每多一轮，就要把 system + 记忆 + 已有工具结果完整重发一次模型，
 * 所以这个值直接决定单条消息的 token 成本上界。
 *
 * 但轮数压得太低会让多步任务永远做不完：登录 phpMyAdmin → 找表 → 点导出
 * 这种流程要 12~15 次工具调用，4 轮时模型每轮都被掐断，只能在
 * 「工具调用轮次已达上限」里收尾，用户看到的就是话说到一半就停。
 * 真正的成本阀门是 MAX_IDENTICAL_TOOL_CALLS（重复调用拦截）、
 * 工具结果压缩，以及连续失败 3 轮提前收尾，不是把轮数砍到 4。
 */
export const MAX_TOOL_ROUNDS = 20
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
