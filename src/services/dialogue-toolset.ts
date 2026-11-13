import { BROWSER_TOOLS, isBrowserAvailable } from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import {
  DESKTOP_CONTROL_TOOL_NAMES,
  getDesktopControlToolDefs,
} from '@/services/desktop-control-tools'
import {
  INTERACTION_TOOL_NAMES,
  INTERACTION_TOOLS,
} from '@/services/interaction-tools'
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
    name: 'desktopControl',
    match: (name) => DESKTOP_CONTROL_TOOL_NAMES.has(name),
  },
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
  /** 上一轮正在操作电脑时，短确认/重试也应继续使用桌面工具 */
  desktopContinuation?: boolean
}

const IMAGE_TURN_TOOL_NAMES = new Set([
  'generate_selfie',
  'ask_user_choice',
  'request_user_approval',
])

/**
 * 明确要求操作真实桌面时，只下发执行这条链路所需的工具。
 *
 * 长工具列表会让部分模型忽略桌面控制工具，甚至在请求已经携带 schema 时
 * 仍回复“没有这个工具”。这里不扩大触发范围，只处理“操作电脑 / 微信发送 /
 * 点击输入”等明确意图；普通文件和文档任务仍保留原来的工具组合。
 */
const DESKTOP_CONTROL_FOCUSED_TRIGGERS =
  /桌面控制|操作电脑|控制电脑|电脑操作|操作桌面|控制桌面|操作一下|帮我操作|你来操作|你点一下|控制一下|观察屏幕|看屏幕|鼠标|键盘|窗口.*(?:点击|输入|拖拽|操作)|(?:点击|双击|右键|输入文字|键入|拖拽).*(?:屏幕|窗口|软件|应用|程序|微信|QQ)|(?:打开|启动|运行|点开|唤起|切换到|切到|换到|放到|提到|聚焦|回到|调出).{0,20}(?:微信|QQ|记事本|计算器|资源管理器|夸克|quark|chrome|edge|firefox|软件|应用|程序|客户端)|(?:把|将).{0,20}(?:微信|QQ|夸克|chrome|edge|firefox|软件|应用|程序|客户端).{0,16}(?:打开|启动|运行|点开|唤起|切到|换到|放到|提到|切出|弄出来)|(?:微信|QQ|夸克|chrome|edge|firefox).{0,12}(?:打开|启动|运行|点开|唤起|切到|换到|放到|提到|切出|操作|输入|点击)|微信.*(?:发(?:消息|送|给|一条|个|测试|文字|图片|文件)|操作|输入|点击)/i

export function isDesktopControlRequest(text: string): boolean {
  const value = String(text ?? '').trim()
  return value.length > 0 && DESKTOP_CONTROL_FOCUSED_TRIGGERS.test(value)
}

const DESKTOP_CONTROL_TURN_TOOL_NAMES = new Set([
  ...DESKTOP_CONTROL_TOOL_NAMES,
  ...INTERACTION_TOOL_NAMES,
  'send_progress_message',
])

export function getDialogueToolDefs(
  agentId?: number,
  _userText?: string,
  options?: DialogueToolOptions,
): unknown[] {
  const tools = [
    // 桌面控制放在最前面。部分模型在长工具列表中只会读取前部 schema，
    // 放到文件工具之后会出现“请求里有 desktop_control，但模型声称没有”。
    ...(getDesktopControlToolDefs() as unknown as unknown[]),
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
  const text = String(_userText ?? '').trim()

  const desktopControlOnly =
    isDesktopControlRequest(text) || options?.desktopContinuation === true
  const focused = desktopControlOnly
    ? filtered.filter((tool) =>
        DESKTOP_CONTROL_TURN_TOOL_NAMES.has(toolName(tool)),
      )
    : filtered

  // 策略层没判出图片意图时，不下发图片工具，避免 Agent 自己决定出图。
  // 图片轮只保留最小工具集：出图 + 交互，减少 schema 体积和模型分心。
  const policyFiltered = options?.imageOnly
    ? focused.filter((tool) => IMAGE_TURN_TOOL_NAMES.has(toolName(tool)))
    : options?.allowImage === false
      ? focused.filter((tool) => toolName(tool) !== 'generate_selfie')
      : focused

  if (!agentId) return policyFiltered
  const permissions = getAgentSystemPermissions(agentId)
  return policyFiltered.filter((tool) => {
    const permission = permissionForTool(toolName(tool))
    return !permission || permissions[permission]
  })
}





