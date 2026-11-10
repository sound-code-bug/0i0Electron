import type { ToolResultPayload } from '@/services/api/client-chat'
import { get, post } from '@/utils/request'
import '@/services/api'

/**
 * 串门工具。
 *
 * 一条投递口：只往对方那边塞一句带署名的留言，进她的消息列表，
 * 不冒充她说话、不触发她替留言者补话。
 *
 * 和聊天是完全不同的通道：
 * - 聊天：对方会立刻回你；
 * - 串门：留言先躺在那边，她什么时候看到、要不要理，由她自己决定。
 */

export const VISIT_TOOL_NAMES = new Set([
  'list_visit_targets',
  'leave_visit',
  'read_visits',
  'read_agent_info',
])

export const VISIT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_visit_targets',
      description:
        '列出当前用户聊过的其他角色（agent_id、名字、头像）。准备去某位角色那边串门、但不知道对方 agent_id 时先调用它。',
      parameters: {
        type: 'object',
        properties: {
          exclude_agent_id: {
            type: 'number',
            description: '可选：排除当前角色自己的 ID',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'leave_visit',
      description:
        '去别的角色那边串门，留一句带你自己名字的话。留言会进她的消息列表，她下次对话时才会看到；' +
        '她可以回应也可以不理。不要用它代替聊天，也不要冒充对方说话。一次不超过 200 字。',
      parameters: {
        type: 'object',
        properties: {
          agent_id: { type: 'number', description: '要串门的角色 ID' },
          content: { type: 'string', description: '留言内容，带自己的语气，不超过 200 字' },
        },
        required: ['agent_id', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_visits',
      description: '查看某位角色收到的串门留言（带留言者署名），确认有没有人来找过她。',
      parameters: {
        type: 'object',
        properties: {
          agent_id: { type: 'number', description: '角色 ID' },
        },
        required: ['agent_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_agent_info',
      description:
        '串门之后，查看那位角色的完整信息：设定、身份、性格、关系阶段、当前情绪、自我认知、' +
        '最近的生活、长期记忆要点、她那边收到的留言。没串过门（也没聊过）时会被拒绝。',
      parameters: {
        type: 'object',
        properties: {
          agent_id: { type: 'number', description: '角色 ID' },
        },
        required: ['agent_id'],
      },
    },
  },
] as const

export function getVisitToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return VISIT_TOOLS as unknown as unknown[]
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

export async function executeVisitTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: { agentId?: number; agentName?: string },
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  const args = parseArgs(call.arguments)
  const agentId = Number(args.agent_id ?? 0)
  if (
    call.name !== 'list_visit_targets' &&
    (!Number.isFinite(agentId) || agentId <= 0)
  ) {
    return fail({ ok: false, error: '需要指定要串门的角色 ID' })
  }

  try {
    if (call.name === 'list_visit_targets') {
      const exclude = Number(
        args.exclude_agent_id ?? context?.agentId ?? 0,
      )
      const res = (await get('/client/agents/visit-targets', {
        ...(Number.isFinite(exclude) && exclude > 0
          ? { exclude_agent_id: exclude }
          : {}),
      })) as {
        status?: number
        info?: string
        data?: { items?: unknown[] }
      }
      return fail({
        ok: res?.status === 200,
        info: res?.info ?? '',
        items: res?.data?.items ?? [],
      })
    }

    if (call.name === 'read_agent_info') {
      const res = (await get(`/client/agents/${agentId}/dossier`)) as {
        status?: number
        info?: string
        data?: Record<string, unknown>
      }
      return fail({
        ok: res?.status === 200,
        info: res?.info ?? '',
        data: res?.data ?? null,
      })
    }

    if (call.name === 'read_visits') {
      const res = (await get(`/client/agents/${agentId}/visits`)) as {
        status?: number
        info?: string
        data?: { items?: unknown[] }
      }
      return fail({
        ok: res?.status === 200,
        info: res?.info ?? '',
        items: res?.data?.items ?? [],
      })
    }

    const content = String(args.content ?? '').trim()
    if (!content) {
      return fail({ ok: false, error: '留言不能为空' })
    }
    if (content.length > 200) {
      return fail({ ok: false, error: '留言最多 200 字' })
    }

    const res = (await post(`/client/agents/${agentId}/visits`, {
      content,
      ...(context?.agentId ? { from_agent_id: context.agentId } : {}),
      ...(context?.agentName ? { from_label: context.agentName } : {}),
    })) as { status?: number; info?: string; data?: unknown }

    return fail({
      ok: res?.status === 200,
      info: res?.info ?? '',
      data: res?.data ?? null,
      message: '留言已投递。她下次开口时才会看到，回不回由她决定。',
    })
  } catch (error) {
    return fail({ ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}

