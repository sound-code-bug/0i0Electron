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
      name: 'wechat_gateway_list_chats',
      description:
        '列出本机微信网关近期收到过消息的会话（群/联系人），包含微信 ID、最近一条消息和上下文 token。需要给某个群/联系人发消息但不知道 ID 时先调用它，按最近消息内容定位目标。',
      parameters: { type: 'object' },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wechat_gateway_send',
      description:
        '通过本机微信网关发送一条文本消息。可以用 to 直接指定微信 ID，也可以用 chat 指定会话 ID/最近消息里的关键词；不能用于群发或骚扰。',
      parameters: {
        type: 'object',
        properties: {
          to: {
            type: 'string',
            description: '微信用户/群 ID（网关消息里的 from_user_id）',
          },
          chat: {
            type: 'string',
            description:
              '可选：会话 ID 或最近消息关键词；提供时自动从近期会话里解析 to 和 context_token',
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
        required: ['text'],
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
      result = { ok: true, data: await api.getStatus() }
    } else if (call.name === 'wechat_gateway_list_chats') {
      result = { ok: true, data: await api.listChats() }
    } else if (call.name === 'wechat_gateway_start_polling') {
      await api.startPolling()
      const status = await api.getStatus()
      /*
       * 主进程 startPollingInternal 在「未绑定 / 已交给服务端托管」时直接 return，
       * 不会报错。原样返回 ok:true，模型会告诉用户「已经恢复了接收」，
       * 实际一条都不会收。这里按状态如实回报。
       */
      if (!status?.polling) {
        throw new Error(
          status?.serverManaged
            ? '微信网关当前由服务端托管，客户端不需要也不应该启动本地轮询'
            : status?.bound
              ? '微信网关未能启动轮询，请稍后重试或查看网关状态'
              : '微信网关还没有绑定微信账号，先在设置里扫码绑定',
        )
      }
      result = { ok: true, data: status }
    } else if (call.name === 'wechat_gateway_stop_polling') {
      await api.stopPolling()
      result = { ok: true, data: await api.getStatus() }
    } else if (call.name === 'wechat_gateway_send') {
      let to = String(args.to ?? '').trim()
      let token = String(args.context_token ?? '').trim()
      const text = String(args.text ?? '').trim()
      const chat = String(args.chat ?? '').trim()
      if (!text) throw new Error('消息内容不能为空')
      if (!to && chat) {
        const chats = await api.listChats()
        const match = chats.find(
          (item) =>
            item.id === chat ||
            item.name.includes(chat) ||
            item.lastText.includes(chat),
        )
        if (!match) throw new Error('近期会话里找不到匹配的微信会话')
        to = match.id
        if (!token) token = match.contextToken
      }
      if (!to) throw new Error('缺少收件人 to 或 chat')
      /*
       * 主进程不会对发送失败抛错，它在 wechat:send 里 catch 后返回
       * { success: false, error }。这里不检查就等于把失败当成功上报，
       * 模型会据此对用户说「已经发了」，而微信那边一条都没出去。
       */
      const sent = await api.sendMessage(to, text, token || undefined)
      if (!sent || sent.success === false) {
        throw new Error(
          sent?.error
            ? `微信发送失败：${sent.error}`
            : '微信发送失败：网关没有返回成功',
        )
      }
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
