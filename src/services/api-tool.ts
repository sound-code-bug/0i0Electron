import type { ToolResultPayload } from '@/services/api/client-chat'
import { get, post, put, del } from '@/utils/request'
import '@/services/api'

/**
 * 通用接口调用工具。
 *
 * 把客户端接口整体暴露给模型，而不是每加一个能力就加一个专用工具：
 * 需要用户资料就 GET /client/users/info，需要站点配置就 GET /client/system-config，
 * 需要会话列表就 GET /client/conversations……模型自己看文档、自己调。
 *
 * 安全边界：只允许 /client/* 路径，且拦掉登录/注册/刷新 token 这类会话级接口。
 */

export const API_TOOL_NAMES = new Set(['call_api'])

const ALLOWED_PREFIX = '/client/'
const BLOCKED_PATHS = [
  /^\/client\/(login|register|logout)$/i,
  /^\/client\/token\/refresh$/i,
  /^\/client\/(users\/change-password|users\/bind-mobile|users\/bind-email)$/i,
]

/** 常用接口清单，直接写进工具描述，模型不用猜。 */
const ENDPOINT_CATALOG = [
  'GET  /client/users/info            当前用户资料（账号/手机/邮箱/积分/会员/注册时间）',
  'GET  /client/system-config         站点名称、版本、版权',
  'GET  /client/conversations?page=1  会话列表',
  'GET  /client/conversations/{uuid}/messages  某个会话的消息',
  'GET  /client/agents?page=1         角色列表（可带 keyword、category）',
  'GET  /client/agents/{id}           单个角色详情',
  'GET  /client/agents/{id}/profile?uuid={会话uuid}  你自己的完整设定（身份/性格/自我认知/故事设定/关系状态）',
  'POST /client/agents/{id}/self/growth  {note, uuid} 给自己记一笔变化（仅影响当前用户，一天一次，≤40字）',
  'GET  /client/skills                技能列表',
  'GET  /client/points/logs?limit=20  积分流水',
  'GET  /client/scheduled-tasks       定时任务列表',
  'GET  /client/notifications         通知列表',
  'GET  /client/recharge-plans        充值套餐',
  'GET  /client/recharge-orders?page=1 充值订单',
  'POST /client/conversations/start   {agent_id} 新建会话',
  'GET  /client/image/options         图片生成能力与价格',
].join('\n')

export const API_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'call_api',
      description:
        '调用客户端后端接口查询或操作数据。需要用户资料、站点信息、会话、角色、技能、积分、订单、定时任务等任何后端数据时用它，' +
        '不要凭记忆或推测回答。只允许 /client/ 开头的路径。\n可用接口：\n' +
        ENDPOINT_CATALOG,
      parameters: {
        type: 'object',
        properties: {
          method: {
            type: 'string',
            enum: ['GET', 'POST', 'PUT', 'DELETE'],
            description: '请求方法，查询用 GET',
          },
          path: {
            type: 'string',
            description: '接口路径，例如 /client/users/info（只接受 /client/ 开头的路径）',
          },
          query: {
            type: 'object',
            description: '查询参数（GET 用），例如 {"page":1,"pageSize":20}',
          },
          body: {
            type: 'object',
            description: '请求体（POST/PUT 用）',
          },
        },
        required: ['method', 'path'],
      },
    },
  },
] as const

export function getApiToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return API_TOOLS as unknown as unknown[]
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

function normalizePath(raw: string): string {
  let path = raw.trim()
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname
    } catch {
      path = ''
    }
  }
  path = path.replace(/^\/?api\/v1/i, '')
  path = path.replace(/^\/?Api/i, '')
  if (path !== '' && !path.startsWith('/')) path = `/${path}`
  return path
}

function clip(value: unknown, limit = 8000): unknown {
  try {
    const text = JSON.stringify(value)
    if (typeof text !== 'string' || text.length <= limit) return value
    return { truncated: true, preview: text.slice(0, limit) }
  } catch {
    return value
  }
}

export async function executeApiTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const method = String(args.method ?? 'GET').toUpperCase()
  const path = normalizePath(String(args.path ?? ''))

  const fail = (error: string): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify({ ok: false, error }),
  })

  if (!path.startsWith(ALLOWED_PREFIX)) {
    return fail(`只允许调用 /client/ 开头的接口，收到：${path || '(空)'}`)
  }
  if (BLOCKED_PATHS.some((pattern) => pattern.test(path))) {
    return fail(`该接口不允许由 agent 调用：${path}`)
  }
  const query = args.query && typeof args.query === 'object' ? (args.query as Record<string, unknown>) : undefined
  const body = args.body && typeof args.body === 'object' ? (args.body as Record<string, unknown>) : undefined

  try {
    let response: unknown
    if (method === 'GET') {
      response = await get(path, (query ?? {}) as Record<string, unknown>, { repeatable: true })
    } else if (method === 'POST') {
      response = await post(path, body ?? {})
    } else if (method === 'PUT') {
      response = await put(path, body ?? {})
    } else {
      response = await del(path, { data: body })
    }

    const payload = response as { status?: number; info?: string; data?: unknown }
    const ok = typeof payload?.status === 'number' ? payload.status === 200 : true

    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok,
        status: payload?.status ?? null,
        info: payload?.info ?? '',
        data: clip(payload?.data ?? null),
      }),
    }
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}

