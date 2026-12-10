import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  fetchWeather,
  webFetchPage,
  webSearchPage,
} from '@/services/api/client-chat'
import { withoutErrorToast } from '@/utils/request'
import type { ImageStrategy } from '@/services/image-strategy'

/**
 * 每个会话最近一次 select_capability 的签名与次数。
 *
 * 模型一旦误以为「工具没到手」，就会反复申请同一组能力，
 * 每次都成功返回却一个动作都不做。用次数戳破它，把循环掐断。
 */
const recentCapabilitySelections = new Map<
  string,
  { key: string; count: number; at: number }
>()

import { executeDesktopTool } from '@/services/desktop-tools'
import { executeSkillScript } from '@/services/skill-runtime'
import { executeLoadLocalSkillTool } from '@/services/local-skill-router'
import {
  executeProgressiveTool,
  PROGRESSIVE_TOOL_NAMES,
} from '@/services/progressive-catalog'

/** 渐进式能力目录的元工具集合：在执行前拦截，不走权限门禁与业务分派。 */
const PROGRESSIVE_TOOL_NAME_SET = new Set<string>(PROGRESSIVE_TOOL_NAMES)

/** 收尾闭环的出口工具名，与服务端 TurnClosingService::TOOL_NAME 保持一致。 */
export const FINISH_TURN_TOOL_NAME = 'finish_turn'

/**
 * 执行 finish_turn：把 speech 原样交回去给循环当作本轮正文。
 *
 * 不当成普通工具结果处理，是因为它产出的是"要说的话"而不是"工具产出"。
 * 循环会从结果的 payload 里取 speech 直接上屏，不再追加第二条消息。
 */
function finishTurnCall(call: {
  tool_call_id: string
  name: string
  arguments: string
}): ToolResultPayload {
  let speech = ''
  let tone = ''
  try {
    const parsed = JSON.parse(call.arguments || '{}') as {
      speech?: unknown
      tone?: unknown
    }
    speech = String(parsed.speech ?? '').trim()
    tone = String(parsed.tone ?? '').trim()
  } catch {
    speech = ''
  }
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify({
      ok: true,
      closed: true,
      delivered: speech !== '',
      speech,
      ...(tone ? { tone } : {}),
    }),
  }
}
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
  CLIENT_UI_TOOL_NAMES,
  executeClientUiTool,
} from '@/services/client-ui-tools'
import {
  TOOL_BUILDER_TOOL_NAMES,
  executeToolBuilder,
} from '@/services/tool-builder'
import {
  VOICE_TOOL_NAMES,
  executeVoiceTool,
  isVoiceAvailable,
} from '@/services/voice-tools'
import {
  isAgentSystemPermissionEnabled,
  permissionForTool,
} from '@/services/system-permissions'
import { TOOL_NAME_ALIASES as CATALOG_TOOL_ALIASES } from '@/services/tool-catalog'
import {
  TASK_RUNNER_TOOL_NAMES,
  executeTaskRunnerTool,
} from '@/services/task-runner-tools'
import { IMAGE_TOOL_NAMES, executeImageTool } from '@/services/image-tools'
import { VIDEO_TOOL_NAMES, executeVideoTool } from '@/services/video-tools'
import {
  PLAN_TASK_TOOL_NAME,
  executePlanTaskTool,
} from '@/services/task-orchestrator'
import { WARDROBE_TOOL_NAMES, executeWardrobeTool } from '@/services/wardrobe-tools'
import { API_TOOL_NAMES, executeApiTool } from '@/services/api-tool'
import { SELF_TOOL_NAMES, executeSelfTool } from '@/services/self-tools'
import { SOUL_TOOL_NAMES, executeSoulTool } from '@/services/soul-tools'
import { VISIT_TOOL_NAMES, executeVisitTool } from '@/services/visit-tools'
import { executeComputerUseTool } from '@/services/computer-use-tool'
import {
  DESKTOP_VISION_TOOL_NAME,
  executeDesktopVisionTool,
} from '@/services/desktop-vision'
import {
  describeCustomTool,
  executeCustomTool,
} from '@/services/custom-tool-registry'

/** 统一 Agent 工具层：客户端工具 schema 与后端 Skill 定义合并后由此分发执行。 */
const WEB_TOOL_NAMES = new Set(['web_search', 'web_fetch'])
const TERMINAL_TOOL_NAMES = new Set(['terminal_exec'])
/**
 * 旧名 → 真实名。清单维护在 tool-catalog.ts 的 aliases 字段，
 * 这里只别名一份引用，避免新增工具时两处都要改。
 */
const TOOL_NAME_ALIASES: Record<string, string> = CATALOG_TOOL_ALIASES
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
  /**
   * 本轮请求实际下发给模型的工具定义集合。
   * 渐进式能力目录用它标注「哪些能力组已经展开」。
   */
  exposedTools?: unknown[]
  /** 当前对话主 Agent ID，用于隔离 Agent 级别的客户端配置 */
  agentId?: number
  /** 当前对话角色名，写本地记忆时作为归档名 */
  agentName?: string
  /** 当前对话角色头像（自拍保脸的参考图） */
  agentAvatar?: string
  /** 当前是否群聊：群像图需要拿到其他成员的头像做参考 */
  isGroup?: boolean
  /** 本轮用户原文：模型误发空工具参数时用于恢复图片描述 */
  userText?: string
  /** 用户最近发送的图片（data URL），换装/参考图生成时作为服装参考 */
  userImages?: string[]
  /** 本轮新发送的图片，不包含历史缓存；视频首帧会优先于角色头像使用 */
  currentUserImages?: string[]
  /**
   * 同一批用户附图，但带着各自用途（素材库维度或按画面粗判出的维度）。
   * `generate_selfie` 靠它把「姿势线稿」当 action、「衣服单品图」当 garment
   * 分别发给图片模型，而不是把所有附图都当成服装参考。
   */
  userImageRefs?: Array<{ type: string; image: string }>
  /**
   * 对话历史里出现过的参考图（素材库姿势/服装、之前生成的图等）。
   * 用户说「穿那个衣服、摆这个姿势」时，模型只写文字是不够的——
   * 这些图要作为 action / garment 参考图一起发给图片模型。
   */
  historyImages?: Array<{ type: string; url: string }>
  /** 策略层本轮判定的图片策略：决定取景/模板/约束，Agent 只负责执行 */
  imageStrategy?: ImageStrategy
  /** 本轮服务端下发的执行模式（fast_chat / context_chat / task / tool_round） */
  executionMode?: string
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
    /*
     * 服务端失败时返回的是 { status: -1, message }，成功时是 { status: 200, message, data }。
     * 这里原来只读 response.info —— 服务端从不返回这个字段，于是任何失败都退化成
     * 同一句「服务端联网查询失败」，403 / SSL / 域名解析这些真实原因全被吞掉。
     */
    const payload = (response ?? {}) as {
      status?: number
      info?: string
      message?: string
      data?: unknown
    }
    const failureReason = String(payload.info ?? payload.message ?? '').trim()
    result =
      payload.status === 200 && payload.data
        ? { ok: true, ...(payload.data as Record<string, unknown>) }
        : {
            ok: false,
            error: failureReason || '服务端联网查询失败',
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
 * 实时天气。
 *
 * city 是可选的：模型手上没有坐标，也不该为了填参数去编一个城市。
 * 没给 city 时服务端返回 need_city，这里原样交给模型——由它决定
 * 是从这轮对话/记忆里取，还是直接问用户。客户端不做任何默认城市。
 */
async function executeWeatherTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  let result: Record<string, unknown>
  try {
    const response = await fetchWeather(String(args.city ?? ''), {
      latitude:
        typeof args.latitude === 'number' ? args.latitude : undefined,
      longitude:
        typeof args.longitude === 'number' ? args.longitude : undefined,
      timezone:
        typeof args.timezone === 'string' ? args.timezone : undefined,
    })
    const payload = (response ?? {}) as {
      status?: number
      info?: string
      message?: string
      data?: unknown
    }
    const failureReason = String(payload.info ?? payload.message ?? '').trim()
    const data =
      payload.data && typeof payload.data === 'object'
        ? (payload.data as Record<string, unknown>)
        : null
    result =
      payload.status === 200 && data
        ? data.need_city === true
          // “缺少城市”是正常的下一步输入请求，不是接口故障。
          ? { ...data, ok: true, status: 'need_city' }
          : data
        : {
            ok: false,
            error: failureReason || '天气接口没有返回结果',
          }
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }

  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(result),
  }
}

/**
 * 按工具名分派到对应本地执行器。
 * 未知工具也返回结构化错误，让模型能自行改用别的方式，而不是整轮失败。
 *
 * 工具执行期间全局错误提示一律静默：失败的原文会作为工具结果回传，
 * 并展示在「工具执行记录」里，不再弹全局 toast。
 */
export async function executeAgentTool(
  rawCall: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: AgentToolContext,
): Promise<ToolResultPayload> {
  return withoutErrorToast(() => dispatchAgentTool(rawCall, context))
}

async function dispatchAgentTool(
  rawCall: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: AgentToolContext,
): Promise<ToolResultPayload> {
  /*
   * 渐进式能力目录的三个元工具（list_capabilities / load_capability / load_skill）
   * 在执行前就拦下：它们只读目录、不碰本机，也不需要权限门禁。
   * currentTools 是本轮请求里实际下发的工具集，用来标注「哪些组已经展开」。
   */
  /*
   * finish_turn 是收尾闭环的出口：它不是"干活的工具"，执行它只是把
   * speech 取出来当作本轮正文。放在最前面拦下，不进权限门禁、不记活动。
   */
  if (rawCall.name === FINISH_TURN_TOOL_NAME) {
    return finishTurnCall(rawCall)
  }

  /*
   * create_task_plan 同 finish_turn 一样不需要权限门禁：它只把计划登记到
   * 服务端，不碰本机、不改外部状态。放在权限检查之前，避免它被当成需要
   * 审批的敏感工具。
   */
  if (rawCall.name === PLAN_TASK_TOOL_NAME) {
    return executePlanTaskTool(rawCall, {
      conversationId: context?.conversationId,
      executionMode: context?.executionMode,
    })
  }

  if (PROGRESSIVE_TOOL_NAME_SET.has(rawCall.name)) {
    const currentTools = Array.isArray(context?.exposedTools)
      ? context.exposedTools
      : []
    const result = await executeProgressiveTool(rawCall, currentTools)
    if (result) return result
  }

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
    !isAgentSystemPermissionEnabled(
      context?.agentId,
      permission,
      context?.conversationId,
    )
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

  if (call.name === 'list_capabilities') {
    // 只读：把本机现有工具的名称与一句话描述交给模型，不含任何参数 schema。
    // 服务端会在 select_capability 的描述里注入同一份目录，这里作为模型主动查询的兜底通道。
    const args = parseArgs(call.arguments)
    const filter = String(args.filter ?? '').trim().toLowerCase()
    let items: Array<{ name: string; description: string }> = []
    try {
      const { getDialogueToolDefs } = await import('@/services/dialogue-toolset')
      items = (getDialogueToolDefs(
        context?.agentId,
        context?.conversationId,
      ) as unknown[])
        .map((tool) => {
          const fn = (tool as { function?: { name?: string; description?: string } })
            .function
          const name = String(fn?.name ?? '').trim()
          const description = String(fn?.description ?? '')
            .replace(/\s+/g, ' ')
            .split(/[。；;！!？?\n]/)[0]
            ?.trim() ?? ''
          return { name, description: description.slice(0, 56) }
        })
        .filter((item) => item.name && item.name !== 'list_capabilities')
        .filter(
          (item) =>
            !filter ||
            item.name.toLowerCase().includes(filter) ||
            item.description.toLowerCase().includes(filter),
        )
    } catch {
      items = []
    }
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: JSON.stringify({ ...args }),
      content: JSON.stringify({
        ok: true,
        type: 'capability_directory',
        count: items.length,
        tools: items,
        note:
          '以上是本机可执行工具的名称与一句话描述。能力组 key 与技能清单由服务端目录给出；' +
          '确定要做什么之后调用 select_capability 选择能力，拿到实际工具结果后再行动。',
      }),
    }
  }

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
    // 选择必须立刻生效：把能力组展开成本机工具名并入路由缓存，
    // 续轮重新裁剪工具时才真的能把这批工具交给模型。
    // 之前只回传选择结果，服务端只能过滤客户端已上报的工具，
    // 预路由判定为闲聊的轮次里 desktop/terminal 整组都没上报，
    // 于是模型反复看到「批了，但手里还是没有」。
    let expandedCount = 0
    let readyTools: string[] = []
    try {
      const [{ capabilityToolNames }, { getDialogueToolDefs }, { expandRoutedCapabilities }] =
        await Promise.all([
          import('@/services/capability-groups'),
          import('@/services/dialogue-toolset'),
          import('@/services/capability-router'),
        ])
      // 只补「本机确实有 + 权限允许」的工具：能力组是服务端口径，
      // 客户端的实际可用集合还要过一遍 getDialogueToolDefs 的过滤。
      const available = new Set(
        (getDialogueToolDefs(context?.agentId, context?.conversationId) as unknown[])
          .map((tool) => {
            const fn = (tool as { function?: { name?: unknown } }).function
            return String(fn?.name ?? '').trim()
          })
          .filter(Boolean),
      )
      readyTools = capabilityToolNames(capabilityKeys).filter((name) =>
        available.has(name),
      )
      expandedCount = expandRoutedCapabilities(
        String(context?.conversationId ?? ''),
        readyTools,
      )
    } catch {
      expandedCount = 0
      readyTools = []
    }
    // 重复申请检测：模型一旦以为「没拿到工具」就会把 select_capability
    // 当救命稻草反复调，每次都成功返回却什么也不做。这里明确告诉它
    // 工具早就在手里，并给出具体工具名，把循环掐断。
    const convId = String(context?.conversationId ?? '')
    const selectionKey = [...capabilityKeys].sort().join('|')
    const now = Date.now()
    const recent = recentCapabilitySelections.get(convId)
    const repeatCount =
      recent && recent.key === selectionKey && now - recent.at < 3 * 60 * 1000
        ? recent.count + 1
        : 1
    recentCapabilitySelections.set(convId, {
      key: selectionKey,
      count: repeatCount,
      at: now,
    })
    const sample = readyTools.slice(0, 6).join('、')
    const hasSkillSelection = skillIds.length > 0
    const readyNote =
      readyTools.length > 0
        ? `这组能力对应的 ${readyTools.length} 个工具${expandedCount > 0 ? '已补进' : '已经在'}你手里（${sample} 等），直接调用它们执行，不要再调用 select_capability 申请，也不要复述申请过程。`
        : hasSkillSelection
          ? `已选择 ${skillIds.length} 个 Skill，服务端会在下一轮提供其依赖工具。直接继续任务，不要再重复调用 select_capability。`
        : '本机没有这些能力组的可用工具（可能未安装或系统权限未开启），换一组能力或改用已有工具完成。'
    const repeatNote =
      repeatCount > 1
        ? `这是本次会话第 ${repeatCount} 次选择同一组能力，工具一直可用，禁止再申请：${sample}。立即用这些工具继续任务。`
        : ''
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
        // Skill 依赖工具由服务端 Registry 注入，客户端本地没有同名能力组
        // 也仍然是有效选择；不能把它误报成“本机没有可用工具”。
        ready: readyTools.length > 0 || hasSkillSelection,
        ready_tools: readyTools.slice(0, 12),
        expanded_tool_count: expandedCount,
        repeat_count: repeatCount,
        note: [readyNote, repeatNote].filter(Boolean).join(' '),
        reason: String(args.reason ?? ''),
      }),
    }
  }

  if (call.name === DESKTOP_VISION_TOOL_NAME) {
    return executeDesktopVisionTool(call)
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

  if (VIDEO_TOOL_NAMES.has(call.name)) {
    return executeVideoTool(call, context)
  }

  if (WARDROBE_TOOL_NAMES.has(call.name)) {
    return executeWardrobeTool(call, context)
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
  // 客户端界面操作（展开侧边浏览器、切面板、跳页面、换主题、滚动、高亮）
  if (CLIENT_UI_TOOL_NAMES.has(call.name)) {
    return executeClientUiTool(call)
  }
  // 自建工具必须先于 executeCustomTool 之前的兜底分派，否则 create_client_tool
  // 会一路落到 desktop 分支被当成未知工具。
  if (TOOL_BUILDER_TOOL_NAMES.has(call.name)) {
    return executeToolBuilder(call, context)
  }
  if (TERMINAL_TOOL_NAMES.has(call.name)) return executeTerminalTool(call)
  if (WECHAT_GATEWAY_TOOL_NAMES.has(call.name)) {
    return executeWechatGatewayTool(call)
  }
  if (call.name === 'weather_now') {
    return executeWeatherTool(call)
  }

  if (WEB_TOOL_NAMES.has(call.name)) {
    return executeWebTool(call, context?.agentId)
  }
  const customResult = await executeCustomTool(call, context)
  if (customResult) return customResult
  return executeDesktopTool(call)
}

/** 素材库维度 → 中文，用于执行记录里的「浏览素材：服装」这类说明 */
const WARDROBE_TYPE_LABEL: Record<string, string> = {
  garment: '服装',
  action: '动作',
  scene: '场景',
  hair: '发型',
  expression: '表情',
  props: '道具',
  lighting: '光影',
  furniture: '家具',
  face: '面部',
  character: '人物',
  body: '身材',
}

/** 工具执行中展示给用户的中文说明（对应 Codex 里「正在搜索…」的进度感） */
export function describeToolCall(name: string, rawArgs: string): string {
  const args = parseArgs(rawArgs)
  const customDescription = describeCustomTool(name, rawArgs)
  if (customDescription) return customDescription
  switch (name) {
    case 'generate_video':
      return '生成视频：' + String(args.action ?? args.prompt ?? '')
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
    case 'client_open_browser': {
      const target = String(args.url ?? '').trim()
      return target ? '展开侧边浏览器：' + target : '展开侧边浏览器'
    }
    case 'client_close_browser':
      return '收起侧边浏览器'
    case 'client_switch_panel': {
      const panel = String(args.panel ?? '') === 'identity' ? '角色面板' : '会话列表'
      return (args.open === false ? '收起' : '展开') + panel
    }
    case 'client_navigate':
      return '切换页面：' + String(args.page ?? '')
    case 'client_set_theme': {
      const mode = String(args.mode ?? '')
      const label = mode === 'dark' ? '黑暗' : mode === 'system' ? '跟随系统' : '明亮'
      return '切换主题：' + label
    }
    case 'client_scroll_messages':
      return String(args.target ?? '') === 'top' ? '滚动到最早消息' : '滚动到最新消息'
    case 'client_highlight':
      return '高亮界面：' + String(args.text ?? args.selector ?? '')
    case 'client_copy_text': {
      const text = String(args.text ?? '')
      const preview = text.length > 40 ? text.slice(0, 40) + '…' : text
      return '复制到剪贴板：' + preview
    }
    case 'client_dom_snapshot':
      return '读取当前客户端界面'
    case 'client_dom_act': {
      const target = String(
        args.selector ?? args.text ?? `${args.x ?? ''},${args.y ?? ''}`,
      )
      return `操作客户端界面（${String(args.action ?? '')}）：${target}`
    }
    case 'web_fetch':
      return '阅读网页：' + String(args.url ?? '')
    case 'weather_now': {
      const city = String(args.city ?? '').trim()
      return city ? '查天气：' + city : '查天气'
    }
    case 'desktop_control_start':
      return '请求桌面控制授权'
    case 'computer_use':
      return '操作电脑：' + String(args.goal ?? '').slice(0, 40)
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
    case 'manage_client_skill':
      return String(args.action ?? '') === 'delete'
        ? '删除 Skill：' + String(args.skill_id ?? '')
        : '修改 Skill：' + String(args.skill_id ?? '')
    case 'create_client_tool':
      return '新增工具：' + String(args.name ?? '')
    case 'delete_client_tool':
      return '删除工具：' + String(args.name ?? '')
    case 'create_scheduled_task':
      return '创建定时任务：' + String(args.title ?? '')
    case 'list_scheduled_tasks':
      return '查看定时任务'
    case 'resolve_scheduled_task':
      return '更新定时任务：' + String(args.action ?? '')
    case 'remember_memory':
      return '记住：' + String(args.content ?? '').slice(0, 40)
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
      return `调用接口：${String(args.method ?? 'GET').toUpperCase()} ${String(args.path ?? '')}`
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
    case 'browse_wardrobe': {
      // 同一个工具兼「浏览」和「按 id 取图」两种用法，标签要分开写，
      // 否则执行记录里只会出现 browse_wardrobe 这个英文名，等于没说明。
      const wardrobeId = Number(args.id)
      const keyword = String(args.keyword ?? '').trim()
      const type = String(args.type ?? '').trim()
      const typeLabel = WARDROBE_TYPE_LABEL[type] ?? type
      if (wardrobeId > 0) return `取素材：编号 ${wardrobeId}`
      if (keyword) return `搜索素材：${keyword}`
      if (typeLabel) return `浏览素材：${typeLabel}`
      return '浏览素材库'
    }
    case 'ask_user_choice':
      return '等待选择：' + String(args.title ?? args.question ?? '')
    case 'request_user_approval':
      return '等待确认：' + String(args.title ?? '')
    case 'list_capabilities':
      return '查看可用能力：' + String(args.filter ?? '全部')
    case 'select_capability': {
      const keys = args.capability_keys ?? args.capability_groups
      return '选择能力：' + (Array.isArray(keys) ? keys.map(String).join('、') : '自动')
    }
    default:
      return name
  }
}

export { registerBrowserCallbacks } from '@/services/browser-tools'
export { registerClientUiBridge } from '@/services/client-ui-tools'
export { getTerminalToolDefs } from '@/services/terminal-tools'





