import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 一次用户消息最多连续执行多少轮工具。
 *
 * 50 轮太长了：一旦工具结果回传失败，模型会不停重试同一个动作，
 * 用户要等两三分钟才停。12 轮足够完成正常的多步任务。
 */
export const MAX_TOOL_ROUNDS = 12
export const MAX_IDENTICAL_TOOL_CALLS = 2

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
