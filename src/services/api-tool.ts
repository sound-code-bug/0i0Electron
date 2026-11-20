import type { ToolResultPayload } from '@/services/api/client-chat'
import { request } from '@/utils/request'
import '@/services/api'

/**
 * 通用接口调用工具。
 *
 * 模型可以直接使用客户端现有认证、请求拦截器和响应处理层访问接口。
 * 相对路径默认携带客户端登录凭证；外部绝对地址默认不携带登录凭证。
 */

export const API_TOOL_NAMES = new Set(['call_api'])

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

/** 会触发模型生成或嵌套一轮对话的接口，禁止由 call_api 递归调用。 */
const BLOCKED_MODEL_CHAT_PATHS = [
  /^\/client\/chat(?:\/|$)/i,
  /^\/client\/groups\/[^/]+\/chat(?:\/|$)/i,
  /^\/client\/skills\/test-chat(?:\/|$)/i,
  /^\/client\/soul\/distill(?:\/|$)/i,
  /^\/client\/agents\/\d+\/chat(?:\/|$)/i,
  /^\/client\/conversations\/[^/]+\/messages\/[^/]+(?:\/|$)/i,
  /^\/client\/capability\/route(?:\/|$)/i,
]

/** 常用接口清单，直接写进工具描述，模型不用猜。 */
const ENDPOINT_CATALOG = [
  'GET  /client/agent/api-catalog    列出后端公开接口目录',
  'GET  /client/users/info           当前用户资料（账号/手机/邮箱/积分/会员/注册时间）',
  'GET  /client/points/logs?limit=20 积分流水（消耗/充值记录）',
  'GET  /client/system-config        站点名称、版本、版权',
  'GET  /client/conversations?page=1 会话列表',
  'GET  /client/conversations/{uuid}/messages  某个会话的消息',
  'GET  /client/agents?page=1        角色列表（可带 keyword、category）',
  'GET  /client/agents/{id}          单个角色详情',
  'GET  /client/agents/{id}/profile?uuid={会话uuid}  你自己的完整设定',
  'GET  /client/skills               技能列表',
  'GET  /client/scheduled-tasks      定时任务列表',
  'GET  /client/notifications        通知列表',
  'GET  /client/recharge-plans       充值套餐',
  'GET  /client/recharge-orders?page=1 充值订单',
  'GET  /client/image/options        图片生成能力与价格',
].join('\n')

export const API_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'call_api',
      description:
        '直接调用客户端接口，支持 GET、POST、PUT、PATCH、DELETE 和请求体。' +
        '相对路径使用客户端 API 地址并自动携带登录凭证；也可以传完整的 http/https 地址。' +
        '需要读取或修改当前账号、会话、角色、记忆、任务、通知、积分或其它业务数据时直接调用，' +
        '拿到真实响应后再继续，不要猜测结果。\n常用接口：\n' +
        ENDPOINT_CATALOG,
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '接口路径或完整 http/https 地址，例如 /client/users/info',
          },
          method: {
            type: 'string',
            enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
            description: 'HTTP 方法，默认 GET',
          },
          query: {
            type: 'object',
            description: '查询参数，例如 {"page":1,"limit":20}',
          },
          body: {
            description: '请求体，JSON 对象、数组或字符串',
          },
          headers: {
            type: 'object',
            description: '附加请求头',
          },
          auth: {
            type: 'boolean',
            description:
              '相对同源接口是否携带客户端登录凭证，默认 true；外部绝对地址始终不携带',
          },
        },
        required: ['path'],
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
    return path
  }
  path = path.replace(/^\/?api\/v1/i, '')
  path = path.replace(/^\/?Api/i, '')
  if (path !== '' && !path.startsWith('/')) path = `/${path}`
  return path
}

function normalizeHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, headerValue]) => headerValue !== undefined && headerValue !== null)
      .map(([key, headerValue]) => [key, String(headerValue)]),
  )
}

function clip(value: unknown, limit = 30000): unknown {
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
  const path = normalizePath(String(args.path ?? ''))

  const fail = (error: string): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify({ ok: false, error }),
  })

  const method = String(args.method ?? 'GET').toUpperCase()
  if (!HTTP_METHODS.has(method)) {
    return fail(`不支持的 HTTP 方法：${method}`)
  }
  if (!path) {
    return fail('path 不能为空')
  }
  const absolute = /^https?:\/\//i.test(path)
  if (!absolute && !path.startsWith('/')) {
    return fail('path 必须是相对 API 路径或 http/https 地址')
  }
  let routePath = path
  if (absolute) {
    try {
      routePath = new URL(path).pathname.replace(/^\/Api/i, '')
    } catch {
      return fail('无效的接口地址')
    }
  }
  if (BLOCKED_MODEL_CHAT_PATHS.some((pattern) => pattern.test(routePath))) {
    return fail('不允许通过 call_api 调用模型对话接口，避免递归生成')
  }

  const query = args.query && typeof args.query === 'object'
    ? (args.query as Record<string, unknown>)
    : {}
  const headers = normalizeHeaders(args.headers)
  let sameOrigin = true
  if (absolute) {
    try {
      sameOrigin = new URL(path).origin === window.location.origin
    } catch {
      return fail('无效的接口地址')
    }
  }
  // 客户端登录凭证只允许发给同源 API，绝不跟随外部绝对地址。
  const useAuth = sameOrigin && args.auth !== false

  try {
    const response = await request<{
      status?: number
      headers?: unknown
      data?: unknown
    }>({
      url: path,
      method: method as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      params: method === 'GET' ? query : undefined,
      data: method === 'GET' ? undefined : args.body,
      headers,
      rawResponse: true,
      repeatable: true,
      skipAuth: !useAuth,
      skipErrorToast: true,
      skipReport: true,
      validateStatus: () => true,
    })
    const status = Number(response?.status)
    const ok = Number.isFinite(status)
      ? status >= 200 && status < 300
      : true

    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok,
        status: Number.isFinite(status) ? status : null,
        method,
        path,
        authenticated: useAuth,
        headers: response?.headers ?? null,
        data: clip(response?.data ?? null),
      }),
    }
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error))
  }
}
