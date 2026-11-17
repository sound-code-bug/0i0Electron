import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  webFetchPage,
  webSearchPage,
} from '@/services/api/client-chat'
import type { ImageStrategy } from '@/services/image-strategy'

import { executeDesktopTool } from '@/services/desktop-tools'
import { executeSkillScript } from '@/services/skill-runtime'
import { executeLoadLocalSkillTool } from '@/services/local-skill-router'
import {
  BROWSER_TOOL_NAMES,
  executeBrowserTool,
  isBrowserAvailable,
  describeBrowserTool,
} from '@/services/browser-tools'
import {
  INTERACTION_TOOL_NAMES,
  ensureToolApproval,
  executeInteractionTool,
} from '@/services/interaction-tools'
import { executeTerminalTool } from '@/services/terminal-tools'
import {
  DESKTOP_CONTROL_TOOL_NAMES,
  executeDesktopControlTool,
} from '@/services/desktop-control-tools'
import {
  WECHAT_GATEWAY_TOOL_NAMES,
  executeWechatGatewayTool,
} from '@/services/wechat-tools'
import {
  CLIENT_ACTION_TOOL_NAMES,
  executeClientActionTool,
} from '@/services/client-action-tools'
import {
  VOICE_TOOL_NAMES,
  executeVoiceTool,
  isVoiceAvailable,
} from '@/services/voice-tools'
import {
  isAgentSystemPermissionEnabled,
  permissionForTool,
} from '@/services/system-permissions'
import {
  TASK_RUNNER_TOOL_NAMES,
  executeTaskRunnerTool,
} from '@/services/task-runner-tools'
import { IMAGE_TOOL_NAMES, executeImageTool } from '@/services/image-tools'
import { API_TOOL_NAMES, executeApiTool } from '@/services/api-tool'
import { SELF_TOOL_NAMES, executeSelfTool } from '@/services/self-tools'
import { SOUL_TOOL_NAMES, executeSoulTool } from '@/services/soul-tools'
import { VISIT_TOOL_NAMES, executeVisitTool } from '@/services/visit-tools'
import { executeComputerUseTool } from '@/services/computer-use-tool'
import {
  describeCustomTool,
  executeCustomTool,
} from '@/services/custom-tool-registry'

/** 统一 Agent 工具层：客户端工具 schema 与后端 Skill 定义合并后由此分发执行。 */
const WEB_TOOL_NAMES = new Set(['web_search', 'web_fetch'])
const TERMINAL_TOOL_NAMES = new Set(['terminal_exec'])
const TOOL_NAME_ALIASES: Record<string, string> = {
  list_dir: 'desktop_list_dir',
  read_file: 'desktop_read_file',
  write_file: 'desktop_write_file',
  search_files: 'desktop_search_files',
  open_path: 'desktop_open_path',
  parse_document: 'desktop_parse_document',
  active_file: 'desktop_active_file',
  run_command: 'terminal_exec',
}
const RETRYABLE_BROWSER_TOOLS = new Set([
  'open_webpage',
  'browser_search',
  'browser_snapshot',
  'browser_read',
  'browser_reload',
])

export function shouldRetryBrowserTool(result: ToolResultPayload): boolean {
  try {
    const payload = JSON.parse(result.content) as {
      ok?: boolean
      error?: string
    }
    if (payload.ok !== false) return false
    const error = String(payload.error ?? '').toLowerCase()
    return (
      error.includes('超时') ||
      error.includes('timeout') ||
      error.includes('页面加载') ||
      error.includes('连接已中断')
    )
  } catch {
    return false
  }
}

async function executeBrowserToolWithRetry(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  signal?: AbortSignal,
): Promise<ToolResultPayload> {
  const first = await executeBrowserTool(call)
  if (
    signal?.aborted ||
    !RETRYABLE_BROWSER_TOOLS.has(call.name) ||
    !shouldRetryBrowserTool(first)
  ) {
    return first
  }

  await new Promise((resolve) => setTimeout(resolve, 800))
  if (signal?.aborted) return first
  return executeBrowserTool(call)
}

export interface AgentToolContext {
  /** 当前对话 uuid，用于「本对话允许」审批与审计 */
  conversationId?: string
  /** 当前对话主 Agent ID，用于隔离 Agent 级别的客户端配置 */
  agentId?: number
  /** 当前对话角色名，写本地记忆时作为归档名 */
  agentName?: string
  /** 当前对话角色头像（自拍保脸的参考图） */
  agentAvatar?: string
  /** 用户最近发送的图片（data URL），换装/参考图生成时作为服装参考 */
  userImages?: string[]
  /** 策略层本轮判定的图片策略：决定取景/模板/约束，Agent 只负责执行 */
  imageStrategy?: ImageStrategy
  /** 中止信号：对话停止时让挂起的审批/选择立即结束 */
  signal?: AbortSignal
  /** 当前界面是否能渲染审批/选择卡片；无 UI 的入口必须拒绝敏感工具 */
  supportsInteraction?: boolean
}

/** 当前运行环境是否具备本地工具执行能力（后端据此从数据库启用工具集） */
export function hasAgentTools(): boolean {
  const hasWeb = typeof window !== 'undefined' && Boolean(window.webTools)
  const hasDesktop = typeof window !== 'undefined' && Boolean(window.desktopTools)
  const hasTerminal = typeof window !== 'undefined' && Boolean(window.terminalTools)
  const hasLocalSkills = typeof window !== 'undefined' && Boolean(window.skillTools)
  const hasDesktopControl =
    typeof window !== 'undefined' && Boolean(window.desktopControl)
  return (
    hasWeb ||
    hasDesktop ||
    hasTerminal ||
    hasLocalSkills ||
    hasDesktopControl ||
    isBrowserAvailable() ||
    isVoiceAvailable()
  )
}

/** 解析模型返回的 arguments JSON 字符串 */
function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    // 一些 OpenAI 兼容网关会在完整 JSON 后重复追加结尾片段，例如
    // {"capability_keys":["desktop"]}窗口"}。优先恢复第一个完整对象，
    // 否则能力选择会被静默解析成空参数，模型看起来执行了却没有真实动作。
    const start = raw.indexOf('{')
    if (start < 0) return {}
    let depth = 0
    let inString = false
    let escaped = false
    for (let index = start; index < raw.length; index += 1) {
      const char = raw[index]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (char === '\\') {
          escaped = true
        } else if (char === '"') {
          inString = false
        }
        continue
      }
      if (char === '"') {
        inString = true
      } else if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          try {
            const parsed = JSON.parse(raw.slice(start, index + 1)) as unknown
            return parsed && typeof parsed === 'object'
              ? (parsed as Record<string, unknown>)
              : {}
          } catch {
            return {}
          }
        }
      }
    }
    return {}
  }
}

/** 执行一个联网工具并构造回传结构（失败不抛错，交由模型判断下一步） */
async function executeWebTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  agentId?: number,
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  let result: Record<string, unknown>
  try {
    const response =
      call.name === 'web_search'
        ? await webSearchPage(String(args.query ?? ''), { agentId })
        : await webFetchPage(String(args.url ?? ''))
    result =
      response.status === 200 && response.data
        ? { ok: true, ...response.data }
        : {
            ok: false,
            error: response.info || '服务端联网查询失败',
          }
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: typeof result === 'string' ? result : JSON.stringify(result),
  }
}

/**
 * 按工具名分派到对应本地执行器。
 * 未知工具也返回结构化错误，让模型能自行改用别的方式，而不是整轮失败。
 */
export async function executeAgentTool(rawCall: {
  tool_call_id: string
  name: string
  arguments: string
}, context?: AgentToolContext): Promise<ToolResultPayload> {
  const alias = TOOL_NAME_ALIASES[rawCall.name]
  const call = alias ? { ...rawCall, name: alias } : rawCall
  const supportsInteraction = context?.supportsInteraction === true
  if (INTERACTION_TOOL_NAMES.has(call.name)) {
    return executeInteractionTool(call, {
      ...context,
      supportsInteraction,
    })
  }

  const permission = permissionForTool(call.name)
  if (
    permission &&
    !isAgentSystemPermissionEnabled(context?.agentId, permission)
  ) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: false,
        denied: true,
        error: `角色未获得“${permission}”系统权限，本次调用已被阻止。`,
      }),
    }
  }

  // 敏感工具不依赖模型“记得先审批”，执行器在这里强制拦截一次。
  const denied = await ensureToolApproval(call, {
    ...context,
    supportsInteraction,
  })
  if (denied) return denied

  if (call.name === 'select_capability') {
    const args = parseArgs(call.arguments)
    const rawCapabilityKeys =
      args.capability_keys ?? args.capability_groups ?? args.capabilities
    const capabilityKeys = Array.isArray(rawCapabilityKeys)
      ? rawCapabilityKeys
          .map((value) => String(value).trim())
          .filter(Boolean)
      : typeof rawCapabilityKeys === 'string'
        ? rawCapabilityKeys.split(/[\s,，]+/).map((value) => value.trim()).filter(Boolean)
        : []
    const skillIds = Array.isArray(args.skill_ids)
      ? args.skill_ids
          .map((value) => Number(value))
          .filter((value) => Number.isFinite(value) && value > 0)
      : []
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: JSON.stringify({
        ...args,
        capability_keys: capabilityKeys,
        skill_ids: skillIds,
      }),
      content: JSON.stringify({
        ok: true,
        type: 'capability_selection',
        capability_keys: capabilityKeys,
        skill_ids: skillIds,
        reason: String(args.reason ?? ''),
      }),
    }
  }

  if (DESKTOP_CONTROL_TOOL_NAMES.has(call.name)) {
    return executeDesktopControlTool(call)
  }

  if (call.name === 'computer_use') {
    return executeComputerUseTool(call, {
      conversationId: context?.conversationId,
      agentId: context?.agentId,
      signal: context?.signal,
    })
  }

  if (BROWSER_TOOL_NAMES.has(call.name)) {
    return executeBrowserToolWithRetry(call, context?.signal)
  }

  if (TASK_RUNNER_TOOL_NAMES.has(call.name)) {
    return executeTaskRunnerTool(call)
  }

  if (IMAGE_TOOL_NAMES.has(call.name)) {
    return executeImageTool(call, context)
  }

  if (API_TOOL_NAMES.has(call.name)) {
    return executeApiTool(call)
  }

  if (SELF_TOOL_NAMES.has(call.name)) {
    return executeSelfTool(call, context)
  }

  if (SOUL_TOOL_NAMES.has(call.name)) {
    return executeSoulTool(call, context)
  }

  if (VISIT_TOOL_NAMES.has(call.name)) {
    return executeVisitTool(call, context)
  }

  if (call.name === 'run_skill_script') {
    return executeSkillScript(call)
  }
  if (call.name === 'load_local_skill') {
    return executeLoadLocalSkillTool(call)
  }
  if (VOICE_TOOL_NAMES.has(call.name)) {
    return executeVoiceTool(call, context?.signal)
  }
  if (CLIENT_ACTION_TOOL_NAMES.has(call.name)) {
    return executeClientActionTool(call, context)
  }
  if (TERMINAL_TOOL_NAMES.has(call.name)) return executeTerminalTool(call)
  if (WECHAT_GATEWAY_TOOL_NAMES.has(call.name)) {
    return executeWechatGatewayTool(call)
  }
  if (WEB_TOOL_NAMES.has(call.name)) {
    return executeWebTool(call, context?.agentId)
  }
  const customResult = await executeCustomTool(call, context)
  if (customResult) return customResult
  return executeDesktopTool(call)
}

/** 工具执行中展示给用户的中文说明（对应 Codex 里「正在搜索…」的进度感） */
export function describeToolCall(name: string, rawArgs: string): string {
  const args = parseArgs(rawArgs)
  const customDescription = describeCustomTool(name, rawArgs)
  if (customDescription) return customDescription
  switch (name) {
    case 'open_webpage':
    case 'browser_search':
    case 'browser_snapshot':
    case 'browser_read':
    case 'browser_click':
    case 'browser_type':
    case 'browser_eval':
    case 'browser_back':
    case 'browser_forward':
    case 'browser_reload':
      return describeBrowserTool(name, rawArgs)
    case 'web_search':
      return '联网搜索：' + String(args.query ?? '')
    case 'web_fetch':
      return '阅读网页：' + String(args.url ?? '')
    case 'desktop_control_start':
      return '请求桌面控制授权'
    case 'desktop_control_stop':
      return '停止桌面控制'
    case 'desktop_observe':
      return '观察屏幕与前台窗口'
    case 'desktop_act':
      return '操作桌面：' + String(args.action ?? '')
    case 'desktop_wait':
      return '等待桌面状态：' + String(args.condition ?? 'delay')
    case 'desktop_windows':
      return '查看当前窗口'
    case 'desktop_focus':
      return '切换窗口：' + String(args.app ?? args.title_contains ?? '')
    case 'desktop_write_file':
      return '写入文件：' + String(args.path ?? '')
    case 'desktop_read_file':
      return '读取文件：' + String(args.path ?? '')
    case 'terminal_exec':
      return '执行命令：' + String(args.command ?? '')
    case 'wechat_gateway_status':
      return '查看微信网关状态'
    case 'wechat_gateway_list_chats':
      return '查看近期微信会话'
    case 'wechat_gateway_start_polling':
      return '启动微信网关接收'
    case 'wechat_gateway_stop_polling':
      return '暂停微信网关接收'
    case 'wechat_gateway_send':
      return '发送微信消息：' + String(args.to ?? '')
    case 'speak_text':
      return '用角色声音朗读：' + String(args.text ?? '').slice(0, 60)
    case 'send_proactive_message':
      return '主动发送消息：' + String(args.content ?? '').slice(0, 80)
    case 'send_progress_message':
      return '同步进度：' + String(args.content ?? '').slice(0, 80)
    case 'create_client_skill':
      return '创建 Skill：' + String(args.name ?? '')
    case 'create_scheduled_task':
      return '创建定时任务：' + String(args.title ?? '')
    case 'list_scheduled_tasks':
      return '查看定时任务'
    case 'resolve_scheduled_task':
      return '更新定时任务：' + String(args.action ?? '')
    case 'write_local_memory':
      return '记到本地：' + String(args.title ?? '')
    case 'read_local_memory':
      return '读取本地记忆：' + String(args.title ?? '')
    case 'camera_look':
      return '调用摄像头查看画面'
    case 'desktop_list_dir':
      return '查看目录：' + String(args.path ?? '桌面目录')
    case 'desktop_search_files':
      return '搜索文件：' + String(args.query ?? '')
    case 'desktop_open_path':
      return '打开本地内容：' + String(args.path ?? '')
    case 'desktop_parse_document':
      return '解析文件：' + String(args.path ?? '')
    case 'desktop_now_playing':
      return '查看当前播放媒体'
    case 'desktop_list_roots':
      return '查看可用磁盘'
    case 'desktop_active_file':
      return '查看当前打开的文件'
    case 'desktop_system_info':
      return '读取系统信息'
    case 'run_script':
    case 'run_server_script': {      const isServer = name === 'run_server_script'
      const runtime = String(args.runtime ?? (isServer ? 'php' : 'node'))
      const code = String(args.code ?? '').replace(/\s+/g, ' ').trim()
      const head = code.length > 56 ? `${code.slice(0, 56)}…` : code
      return `${isServer ? '服务器脚本' : '本机脚本'}（${runtime}）${head ? '：' + head : ''}`
    }
    case 'generate_selfie':
      return '生成自拍：' + String(args.scene ?? '').slice(0, 40)
    case 'generate_image':
      return '生成图片：' + String(args.prompt ?? '').slice(0, 40)
    case 'call_api':
      return '查询接口：' + String(args.path ?? '')
    case 'load_local_skill':
      return '加载本地技能：' + String(args.skill_id ?? '')
    case 'record_self_growth':
      return '记录变化：' + String(args.note ?? '').slice(0, 40)
    case 'update_self_soul':
      return '修改本地设定：' + String(args.section ?? '文末')
    case 'leave_visit':
      return `串门：去角色 ${String(args.agent_id ?? '')} 那边留言`
    case 'list_visit_targets':
      return '查看可以串门的角色'
    case 'read_visits':
      return `查看串门留言：角色 ${String(args.agent_id ?? '')}`
    case 'read_agent_info':
      return `串门档案：角色 ${String(args.agent_id ?? '')}`
    case 'ask_user_choice':
      return '等待选择：' + String(args.title ?? args.question ?? '')
    case 'request_user_approval':
      return '等待确认：' + String(args.title ?? '')
    case 'select_capability':
      return '选择能力：' + (
        Array.isArray(args.capability_keys ?? args.capability_groups)
          ? (args.capability_keys ?? args.capability_groups as unknown[])
              .map(String)
              .join('、')
          : '自动'
      )
    default:
      return name
  }
}

export { registerBrowserCallbacks } from '@/services/browser-tools'
export { getTerminalToolDefs } from '@/services/terminal-tools'





