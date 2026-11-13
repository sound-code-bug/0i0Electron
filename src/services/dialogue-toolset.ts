import { BROWSER_TOOLS, isBrowserAvailable } from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import { INTERACTION_TOOLS } from '@/services/interaction-tools'
import { getTerminalToolDefs } from '@/services/terminal-tools'
import { getWechatGatewayToolDefs } from '@/services/wechat-tools'
import { getVoiceToolDefs } from '@/services/voice-tools'
import {
  getAgentSystemPermissions,
  permissionForTool,
} from '@/services/system-permissions'
import { SKILL_SCRIPT_TOOL } from '@/services/skill-runtime'
import { LOCAL_SKILL_TOOL } from '@/services/local-skill-router'
import { getTaskRunnerToolDefs } from '@/services/task-runner-tools'
import { getImageToolDefs } from '@/services/image-tools'
import { getApiToolDefs } from '@/services/api-tool'
import { getSoulToolDefs } from '@/services/soul-tools'
import { getVisitToolDefs } from '@/services/visit-tools'
import { getDisabledSystemPlugins } from '@/services/system-plugin-catalog'
import { COMPUTER_USE_TOOL } from '@/services/computer-use-tool'

/**
 * 构建当前客户端可用的工具目录。
 *
 * 客户端负责上报“系统插件已启用且本机可执行”的工具，后端决策模型负责
 * 选择一个插件，再把该插件的 schema 交给主模型。关键词裁剪只能留在
 * 后端路由层，不能在候选目录阶段提前删除工具。
 */
interface ToolGroup {
  /** 系统插件 key，用于应用用户在设置中的开关 */
  name: string
  /** 判断某个工具是否属于该组 */
  match: (toolName: string) => boolean
}

const GROUPS: ToolGroup[] = [
  {
    name: 'browser',
    match: (name) =>
      name.startsWith('browser_') ||
      name === 'open_webpage' ||
      name === 'open_desktop_browser',
  },
  {
    name: 'wechatDesktop',
    match: (name) => name === 'wechat_send',
  },
  {
    name: 'desktopGui',
    match: (name) =>
      name === 'desktop_control' || name === 'computer_use',
  },
  {
    name: 'desktopFiles',
    match: (name) =>
      [
        'desktop_list_roots',
        'desktop_active_file',
        'desktop_search_files',
        'desktop_open_path',
        'desktop_write_file',
        'desktop_read_file',
        'desktop_parse_document',
        'desktop_list_dir',
      ].includes(name),
  },
  {
    name: 'desktopSystem',
    match: (name) =>
      [
        'desktop_system_info',
        'desktop_now_playing',
        'desktop_system_status',
        'desktop_running_apps',
        'desktop_installed_apps',
      ].includes(name),
  },
  {
    name: 'wechatGateway',
    match: (name) => name.startsWith('wechat_gateway_'),
  },
  {
    name: 'memory',
    match: (name) =>
      [
        'save_agent_learning',
        'write_local_memory',
        'read_local_memory',
      ].includes(name),
  },
  {
    name: 'skills',
    match: (name) => name === 'create_client_skill',
  },
  {
    name: 'api',
    match: (name) => name === 'call_api',
  },
  {
    name: 'personal',
    match: (name) =>
      [
        'update_self_soul',
        'list_visit_targets',
        'leave_visit',
        'read_visits',
        'read_agent_info',
      ].includes(name),
  },
  {
    name: 'image',
    match: (name) => name === 'generate_selfie',
  },
  {
    name: 'voice',
    match: (name) => name === 'speak_text',
  },
  {
    name: 'taskRunner',
    match: (name) =>
      name === 'run_script' || name === 'run_server_script',
  },
  {
    name: 'terminal',
    match: (name) => name === 'terminal_exec',
  },
  {
    name: 'schedule',
    match: (name) =>
      name === 'create_scheduled_task' ||
      name === 'list_scheduled_tasks' ||
      name === 'resolve_scheduled_task' ||
      name === 'send_proactive_message',
  },
  {
    name: 'camera',
    match: (name) => name === 'camera_look',
  },
]

/** 工具名：兼容各种 tool 结构 */
function toolName(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '') : ''
}

export interface DialogueToolOptions {
  /** 策略层判定本轮不需要出图时，直接不下发 generate_selfie */
  allowImage?: boolean
  /** 图片轮最小工具集：只给 generate_selfie 和交互确认，避免大工具包把出图工具挤掉 */
  imageOnly?: boolean
  /** 本地技能路由降级时，允许主模型从目录中按需加载正文 */
  allowLocalSkill?: boolean
}

const IMAGE_TURN_TOOL_NAMES = new Set([
  'generate_selfie',
  'ask_user_choice',
  'request_user_approval',
])

export function getDialogueToolDefs(
  agentId?: number,
  _userText?: string,
  options?: DialogueToolOptions,
): unknown[] {
  const tools = [
    ...(isBrowserAvailable()
      ? (BROWSER_TOOLS as unknown as unknown[])
      : []),
    ...(getDesktopToolDefs() as unknown as unknown[]),
    COMPUTER_USE_TOOL as unknown,
    ...(getTerminalToolDefs() as unknown as unknown[]),
    ...(getWechatGatewayToolDefs() as unknown as unknown[]),
    ...(getClientActionToolDefs() as unknown as unknown[]),
    ...(getVoiceToolDefs() as unknown as unknown[]),
    ...(INTERACTION_TOOLS as unknown as unknown[]),
    // 通用执行层：常驻。任何任务都可以写成脚本跑掉，
    // 不因为它没命中关键词就去开浏览器点后台。
    ...(getTaskRunnerToolDefs() as unknown[]),
    // 出图：角色自拍/照片，样貌取自头像。
    ...(getImageToolDefs() as unknown[]),
    // 资料查询：用户档案 / 系统信息，按需调接口
    ...(getApiToolDefs() as unknown[]),
    // 本地设定修改：只写这台机器的 SOUL.md，不动服务器上的角色设定
    ...(getSoulToolDefs() as unknown[]),
    // 串门：投一句带署名的留言到对方那边，不冒充她说话
    ...(getVisitToolDefs() as unknown[]),
    // 技能脚本执行：常驻，技能说明里写了“运行脚本”时才用得上
    SKILL_SCRIPT_TOOL as unknown,
    ...(options?.allowLocalSkill
      ? [LOCAL_SKILL_TOOL as unknown]
      : []),
  ]

  // 系统插件开关：关闭的插件不再下发给模型，决策模型也就不会选到它。
  const disabledPlugins = getDisabledSystemPlugins()
  const availableTools =
    disabledPlugins.size === 0
      ? tools
      : tools.filter((tool) => {
          const name = toolName(tool)
          if (!name) return true
          if (
            disabledPlugins.has('interaction') &&
            (name === 'request_user_approval' || name === 'ask_user_choice')
          ) {
            return false
          }
          if (disabledPlugins.has('desktopGui') && name === 'computer_use') {
            return false
          }
          if (disabledPlugins.has('terminal') && name === 'run_as_admin') {
            return false
          }
          const group = GROUPS.find((item) => item.match(name))
          return !group || !disabledPlugins.has(group.name)
        })

  // 客户端只负责提供“当前已启用且可用的能力目录”。具体加载哪一组由
  // 后端决策模型统一选择，避免客户端先按关键词误删 schema，导致路由
  // 模型根本看不到 desktop_gui 等候选。
  const filtered = availableTools

  // 策略层没判出图片意图时，不下发图片工具，避免 Agent 自己决定出图。
  // 图片轮只保留最小工具集：出图 + 交互，减少 schema 体积和模型分心。
  const policyFiltered = options?.imageOnly
    ? filtered.filter((tool) => IMAGE_TURN_TOOL_NAMES.has(toolName(tool)))
    : options?.allowImage === false
      ? filtered.filter((tool) => toolName(tool) !== 'generate_selfie')
      : filtered

  if (!agentId) return policyFiltered
  const permissions = getAgentSystemPermissions(agentId)
  return policyFiltered.filter((tool) => {
    const permission = permissionForTool(toolName(tool))
    return !permission || permissions[permission]
  })
}





