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

/**
 * DELETE 不开放。
 *
 * 这个工具给的是「查 + 改」的权限：读数据、改设定、调接口都行，删除一律拒绝。
 * 拦在客户端执行器里，不只靠 schema 不列 DELETE —— 模型仍可能手写 method。
 */
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH'])

const BLOCKED_METHODS = new Set(['DELETE'])

/** 会触发模型生成或嵌套一轮对话的接口，禁止由 call_api 递归调用。 */
const BLOCKED_MODEL_CHAT_PATHS = [
  /^\/client\/chat(?:\/|$)/i,
  /^\/client\/groups\/[^/]+\/chat(?:\/|$)/i,
  /^\/client\/groups\/[^/]+\/relay(?:\/|$)/i,
  /^\/client\/skills\/test-chat(?:\/|$)/i,
  /^\/client\/soul\/distill(?:\/|$)/i,
  /^\/client\/agents\/\d+\/chat(?:\/|$)/i,
  /^\/client\/conversations\/[^/]+\/messages\/[^/]+(?:\/|$)/i,
  /^\/client\/capability\/route(?:\/|$)/i,
]

/**
 * 路径白名单：只放行客户端自己的接口。
 *
 * 这一批 /client/* 都按登录用户过滤，模型最多看到当前账号自己的数据。
 * 管理端那一批不在这个前缀下：/client-users（改积分、冻结）、/recharge-orders
 * （退款）、/users、/roles、/system-logs、/llm-logs、/plugins、/tools……
 * 不管登录的账号是不是超管，模型都碰不到。
 *
 * 之前只禁了 DELETE，路径不限，账号越权就直接变成模型越权。
 */
const ALLOWED_PATH_PREFIX = '/client/'

/** /client/ 下混着的管理端接口：白名单拦前缀，这里补这一类。 */
const BLOCKED_ADMIN_PATHS = [
  /^\/client\/menus\/manage(?:\/|$)/i,
  /^\/client\/system-config\/manage(?:\/|$)/i,
]

/** 本机与内网地址：不拿这个工具去打自己的后端或局域网，避免被提示注入指使。 */
const BLOCKED_PRIVATE_HOST = /^(?:localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[::1\])/i

/**
 * 常用接口清单，直接写进工具描述，模型不用猜。
 *
 * 每一条都必须能在 routes/api.php 里对上真实路由：写错一条，模型照着调就是 404，
 * 比不给清单更糟。清单外的接口一律让它先查 /client/agent/api-catalog。
 */
const ENDPOINT_CATALOG = [
  'GET  /client/agent/api-catalog    列出后端完整接口目录（清单里没有的先查这个）',
  'GET  /client/users/info           当前用户资料（账号/手机/邮箱/会员/注册时间）',
  'GET  /client/user/points          当前用户积分余额',
  'GET  /client/system-config        站点名称、版本、版权',
  'GET  /client/conversations        会话列表',
  'GET  /client/conversations/{uuid}/messages  某个会话的消息',
  'GET  /client/agents               角色列表（可带 keyword、category）',
  'GET  /client/agents/{id}          单个角色详情',
  'GET  /client/agents/{id}/profile  你自己的完整设定',
  'GET  /client/skills               技能列表',
  'GET  /client/scheduled-tasks      定时任务列表',
  'GET  /client/notifications        通知列表',
  'GET  /client/recharge/options     充值套餐',
  'GET  /client/recharge/records     充值订单记录',
  'GET  /client/image/options        图片生成能力与价格',
  'GET  /client/video/options        视频生成能力与价格',
  'POST /client/video/generate       提交视频生成任务',
  'GET  /client/video/tasks/{id}     查询视频生成任务',
].join('\n')

export const API_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'call_api',
      description:
        '直接调用客户端接口，支持 GET、POST、PUT、PATCH 和请求体；DELETE 一律拒绝。' +
        '可调范围只有 /client/ 下的客户端接口（都属于当前账号自己的数据），' +
        '管理端接口（/client-users、/recharge-orders、/users、/roles 等）一律拒绝。' +
        '相对路径使用客户端 API 地址并自动携带登录凭证；也可以传完整的 http/https 地址。' +
        '需要读取或修改当前账号、会话、角色、记忆、任务、通知、积分或其它业务数据时直接调用，' +
        '拿到真实响应后再继续，不要猜测结果；接口报错就把错误如实说出来，' +
        '不要改口成「我没有这个能力」。\n常用接口：\n' +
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
            enum: ['GET', 'POST', 'PUT', 'PATCH'],
            description: 'HTTP 方法，默认 GET。DELETE 不开放。',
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
  // 校验前解码并规范化 dot-segment：/client/%2e%2e/users、
  // /client/../users 这类形态字符串校验看不出来，服务端却会规范化。
  // 解码失败/含反斜杠/编码斜杠直接返回空串，由调用方拒绝。
  if (path.includes('\\') || /%2f|%5c/i.test(path)) return ''
  try {
    const decoded = decodeURIComponent(path)
    const normalized = new URL(decoded, 'http://placeholder.invalid').pathname
    return normalized
  } catch {
    return ''
  }
}

const ALLOWED_HEADERS = new Set([
  'accept',
  'accept-language',
  'content-type',
  'x-requested-with',
])

function normalizeHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  // 只放行无害头：Authorization/Cookie 等由请求层统一管理，模型不得自带。
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(
        ([key, headerValue]) =>
          headerValue !== undefined &&
          headerValue !== null &&
          ALLOWED_HEADERS.has(key.toLowerCase()),
      )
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
  // 先判 DELETE：模型可能在 arguments 里手写 method，绕过 schema 的枚举。
  if (BLOCKED_METHODS.has(method)) {
    return fail('DELETE 不开放：这个工具只能查询和修改，不能删除任何数据。')
  }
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
  let sameOrigin = true
  if (absolute) {
    try {
      const target = new URL(path)
      routePath = decodeURIComponent(target.pathname).replace(/^\/Api/i, '')
      sameOrigin = target.origin === window.location.origin
      if (!sameOrigin && BLOCKED_PRIVATE_HOST.test(target.hostname)) {
        return fail(
          '不允许通过 call_api 访问本机或内网地址；要查平台数据请用 /client/ 开头的相对路径。',
        )
      }
    } catch {
      return fail('无效的接口地址')
    }
  }
  if (BLOCKED_MODEL_CHAT_PATHS.some((pattern) => pattern.test(routePath))) {
    return fail('不允许通过 call_api 调用模型对话接口，避免递归生成')
  }
  /*
   * 白名单只管「打向这个后端的调用」：相对路径，以及同源的绝对地址。
   * 外部公网地址是另一类（天气、第三方 API），那里不携带登录凭证。
   */
  if (!absolute || sameOrigin) {
    if (!routePath.startsWith(ALLOWED_PATH_PREFIX)) {
      return fail(
        `只能调用 /client/ 下的客户端接口，${routePath} 不在范围内。` +
        '需要平台数据时先查 GET /client/agent/api-catalog 拿到准确路径。',
      )
    }
    if (BLOCKED_ADMIN_PATHS.some((pattern) => pattern.test(routePath))) {
      return fail('这是管理端接口，call_api 不开放。')
    }
  }

  const query = args.query && typeof args.query === 'object'
    ? (args.query as Record<string, unknown>)
    : {}
  const headers = normalizeHeaders(args.headers)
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
      params: Object.keys(query).length > 0 ? query : undefined,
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
      : false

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
