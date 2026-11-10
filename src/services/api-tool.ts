import type { ToolResultPayload } from '@/services/api/client-chat'
import { get } from '@/utils/request'
import '@/services/api'

/**
 * 只读接口查询工具。
 *
 * 把客户端「可查的接口」整体暴露给模型：需要用户资料、积分流水、会话、角色、
 * 技能、订单等数据时自己查，而不是靠提示词里的快照或凭空猜。
 *
 * 安全边界（硬编码，不靠模型自觉）：
 * - 只允许 GET，任何写操作一律拒绝；
 * - 只允许 /client/* 路径；
 * - 拦掉登录/注册/改密码这类会话级接口。
 */

export const API_TOOL_NAMES = new Set(['call_api'])

const ALLOWED_PREFIX = '/client/'

/** 只读也要拦的路径：会话级或凭据相关。 */
const BLOCKED_PATHS = [
  /^\/client\/(login|register|logout)$/i,
  /^\/client\/token\/refresh$/i,
  /^\/client\/(users\/change-password|users\/bind-mobile|users\/bind-email)$/i,
]

/** 常用接口清单，直接写进工具描述，模型不用猜。 */
const ENDPOINT_CATALOG = [
  'GET  /client/agent/api-catalog    列出所有可查(GET)接口 —— 不确定有什么接口时先调它',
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
        '只读查询客户端后端接口。需要用户资料、积分流水、站点信息、会话、角色、技能、订单、定时任务等任何后端数据时用它，' +
        '不要凭记忆或推测回答。**只能 GET 查询，不能做任何写操作（新建/修改/删除/支付都不行）**。' +
        '只允许 /client/ 开头的路径；不确定有哪些接口时先查 GET /client/agent/api-catalog。\n常用接口：\n' +
        ENDPOINT_CATALOG,
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '接口路径，例如 /client/users/info 或 /client/points/logs（只接受 /client/ 开头）',
          },
          query: {
            type: 'object',
            description: '查询参数，例如 {"page":1,"limit":20}',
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
  const path = normalizePath(String(args.path ?? ''))

  const fail = (error: string): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify({ ok: false, error }),
  })

  // 硬编码只读：即使模型传了 method 也只接受 GET。
  const requested = String(args.method ?? 'GET').toUpperCase()
  if (requested !== 'GET') {
    return fail(`call_api 是只读接口，只能 GET 查询，不能 ${requested}`)
  }
  if (!path.startsWith(ALLOWED_PREFIX)) {
    return fail(`只允许查询 /client/ 开头的接口，收到：${path || '(空)'}`)
  }
  if (BLOCKED_PATHS.some((pattern) => pattern.test(path))) {
    return fail(`该接口不允许由 agent 查询：${path}`)
  }

  const query = args.query && typeof args.query === 'object'
    ? (args.query as Record<string, unknown>)
    : {}

  try {
    const response = await get(path, query, { repeatable: true })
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
