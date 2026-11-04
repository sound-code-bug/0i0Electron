import type { ToolResultPayload } from '@/services/api/client-chat'

/**
 * 微信网关（iLink Bot）控制工具。
 *
 * 只在 Electron 主进程注册了微信网关、且渲染层拿到 window.wechatGateway 时下发。
 * 绑定/解绑仍由设置页扫码完成；这里只开放状态、轮询开关和发送，避免模型
 * 在聊天中误触发解绑。
 */
export const WECHAT_GATEWAY_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'wechat_gateway_status',
      description:
        '查看本机微信网关的绑定状态、昵称、轮询状态和最近错误。用户询问微信是否在线、为什么收不到微信消息、或要求检查网关时使用。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wechat_gateway_start_polling',
      description:
        '启动微信网关的长轮询，让客户端重新开始接收微信消息。仅在用户明确要求恢复/启动微信接收时使用。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wechat_gateway_stop_polling',
      description:
        '停止微信网关的长轮询，暂时停止接收微信消息。仅在用户明确要求暂停微信接收时使用。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wechat_gateway_send',
      description:
        '通过本机微信网关向指定微信用户发送一条文本消息。仅在用户明确给出收件人 ID 并要求发送微信消息时使用；不能用于群发或骚扰。',
      parameters: {
        type: 'object',
        properties: {
          to: {
            type: 'string',
            description: '微信用户 ID（网关消息里的 from_user_id）',
          },
          text: {
            type: 'string',
            description: '要发送的文本内容',
          },
          context_token: {
            type: 'string',
            description:
              '可选：该微信用户最近一条入站消息的 context_token；留空时使用网关缓存的最近 token',
          },
        },
        required: ['to', 'text'],
      },
    },
  },
] as const

export const WECHAT_GATEWAY_TOOL_NAMES = new Set(
  WECHAT_GATEWAY_TOOLS.map((tool) => tool.function.name as string),
)

export function getWechatGatewayToolDefs(): unknown[] {
  if (typeof window === 'undefined' || !window.wechatGateway) return []
  return WECHAT_GATEWAY_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export async function executeWechatGatewayTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  let result: unknown
  try {
    const api = window.wechatGateway
    if (!api) {
      throw new Error('微信网关仅在桌面客户端可用')
    }
    const args = parseArgs(call.arguments)
    if (call.name === 'wechat_gateway_status') {
      const status = await api.getStatus()
      result = { ok: true, data: status }
    } else if (call.name === 'wechat_gateway_start_polling') {
      await api.startPolling()
      result = { ok: true, data: await api.getStatus() }
    } else if (call.name === 'wechat_gateway_stop_polling') {
      await api.stopPolling()
      result = { ok: true, data: await api.getStatus() }
    } else if (call.name === 'wechat_gateway_send') {
      const to = String(args.to ?? '').trim()
      const text = String(args.text ?? '').trim()
      if (!to) throw new Error('缺少收件人 to')
      if (!text) throw new Error('消息内容不能为空')
      const token = String(args.context_token ?? '').trim()
      await api.sendMessage(to, text, token || undefined)
      result = { ok: true, data: { sent: true, to } }
    } else {
      throw new Error(`不支持的微信网关工具：${call.name}`)
    }
  } catch (error) {
    result = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}
