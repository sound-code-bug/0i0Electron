import type { ToolResultPayload } from '@/services/api/client-chat'
import { post } from '@/utils/request'
import '@/services/api'

/**
 * 自我改写工具（唯一带写入的专用通道）。
 *
 * 通用接口访问走 call_api：查数据、改设定、发消息都能做（只禁 DELETE）。
 * 真正要单独开一条的原因不是「call_api 只读」，而是这个字段只该由角色本人改：
 * 只允许写「这阵子的变化」，且服务端有字数、条数、频率限制。
 */

export const SELF_TOOL_NAMES = new Set(['record_self_growth'])

export const SELF_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'record_self_growth',
      description:
        '给自己记一笔「这阵子的变化」：只有当你在这段关系里真的改变了看法、习惯或在意的东西时才用。' +
        '一句话，不超过 40 字；同一个角色每天最多记一次；只影响当前用户，不会改变其他用户看到的角色。' +
        '微小情绪波动、为了讨好对方的改动，都不要记。',
      parameters: {
        type: 'object',
        properties: {
          note: {
            type: 'string',
            description: '一句话描述变化，例如「被挑刺时不再急着证明自己，先问她到底想要什么」',
          },
        },
        required: ['note'],
      },
    },
  },
] as const

export function getSelfToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return SELF_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export async function executeSelfTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: { agentId?: number; conversationId?: string },
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  if (!context?.agentId || !context?.conversationId) {
    return fail({ ok: false, error: '当前没有可用的角色或会话' })
  }

  const args = parseArgs(call.arguments)
  const note = String(args.note ?? '').trim()
  if (!note) {
    return fail({ ok: false, error: '缺少要记录的内容' })
  }

  try {
    const response = (await post(
      `/client/agents/${context.agentId}/self/growth`,
      { note, uuid: context.conversationId },
    )) as { status?: number; info?: string; data?: unknown }

    const ok = response?.status === 200
    return fail({
      ok,
      info: response?.info ?? '',
      data: response?.data ?? null,
      ...(ok ? {} : { error: response?.info || '记录失败' }),
    })
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
