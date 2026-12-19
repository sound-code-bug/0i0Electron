import {
  BROWSER_TOOLS,
  WEB_TOOLS,
  isBrowserAvailable,
} from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getClientUiToolDefs } from '@/services/client-ui-tools'
import { getToolBuilderToolDefs } from '@/services/tool-builder'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import {
  getDesktopControlToolDefs,
} from '@/services/desktop-control-tools'
import { COMPUTER_USE_TOOL } from '@/services/computer-use-tool'
import { INTERACTION_TOOLS } from '@/services/interaction-tools'
import { getTerminalToolDefs } from '@/services/terminal-tools'
import { getWechatGatewayToolDefs } from '@/services/wechat-tools'
import { getVoiceToolDefs } from '@/services/voice-tools'
import {
  getAgentSystemPermissions,
  permissionForTool,
} from '@/services/system-permissions'
import { SKILL_SCRIPT_TOOL } from '@/services/skill-runtime'
import {
  LIST_CAPABILITIES_TOOL,
  LOAD_CAPABILITY_TOOL,
  LOAD_SKILL_TOOL,
} from '@/services/progressive-catalog'
import { getTaskRunnerToolDefs } from '@/services/task-runner-tools'
import { getImageToolDefs } from '@/services/image-tools'
import { getVideoToolDefs } from '@/services/video-tools'
import { getWardrobeToolDefs } from '@/services/wardrobe-tools'
import { getApiToolDefs } from '@/services/api-tool'
import { getSoulToolDefs } from '@/services/soul-tools'
import { getVisitToolDefs } from '@/services/visit-tools'
import { getCustomToolDefinitions } from '@/services/custom-tool-registry'
import { PLAN_TASK_TOOL } from '@/services/task-orchestrator'

/**
 * 构建当前客户端可用的工具目录。
 *
 * 客户端负责上报“系统插件已启用且本机可执行”的工具，主模型在同一个
 * Agent Loop 中按需调用 list_capabilities / load_capability / load_skill。
 * 不存在另一条能力预路由来替它选择插件。
 */
/**
 * 仅用于客户端维护“当前是否存在桌面任务”的会话状态。
 * 它不再参与任何工具裁剪；工具选择统一交给后端决策模型。
 */
const DESKTOP_CONTROL_FOCUSED_TRIGGERS =
  /桌面控制|操作电脑|控制电脑|电脑操作|操作桌面|控制桌面|操作一下|帮我操作|你来操作|你点一下|控制一下|观察屏幕|看屏幕|鼠标|键盘|窗口.*(?:点击|输入|拖拽|操作)|(?:点击|双击|右键|输入文字|键入|拖拽).*(?:屏幕|窗口|软件|应用|程序|微信|QQ)|(?:打开|启动|运行|点开|唤起|切换到|切到|换到|放到|提到|聚焦|回到|调出).{0,20}(?:微信|QQ|记事本|计算器|资源管理器|夸克|quark|chrome|edge|firefox|软件|应用|程序|客户端)|(?:把|将).{0,20}(?:微信|QQ|夸克|chrome|edge|firefox|软件|应用|程序|客户端).{0,16}(?:打开|启动|运行|点开|唤起|切到|换到|放到|提到|切出|弄出来)|(?:微信|QQ|夸克|chrome|edge|firefox).{0,12}(?:打开|启动|运行|点开|唤起|切到|换到|放到|提到|切出|操作|输入|点击)|微信.*(?:发(?:消息|送|给|一条|个|测试|文字|图片|文件)|操作|输入|点击)/i

export function isDesktopControlRequest(text: string): boolean {
  const value = String(text ?? '').trim()
  return value.length > 0 && DESKTOP_CONTROL_FOCUSED_TRIGGERS.test(value)
}

/** 工具名：兼容各种 tool 结构 */
function toolName(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '') : ''
}

/** 属于「联网检索」的工具：模型关闭「联网查询」后一个都不能下发。 */
const WEB_RETRIEVAL_TOOL_NAMES = new Set([
  'web_search',
  'web_fetch',
  'weather_now',
  'browser_search',
  'browser_read',
])

export function getDialogueToolDefs(
  agentId?: number,
  conversationId?: string | null,
  options?: {
    /**
     * 后台该模型是否支持工具调用。false 时整份工具目录为空：
     * 客户端不请求路由、不上报 schema，模型手里没有任何工具。
     */
    functionCallEnabled?: boolean
    /** 后台该模型是否开启联网查询。false 时剔除检索类工具。 */
    webSearchEnabled?: boolean
    /**
     * 执行优先模式：跳过角色级单项权限过滤，下发全部执行工具。
     * 该模式是用户显式开启的会话级授权，语义等同“最大权限”，
     * 只是把放行范围提前到工具下发阶段，避免模型连 schema 都看不到。
     */
    executionFirst?: boolean
  },
): unknown[] {
  // 关闭工具调用：连能力选择器、能力目录都不给，模型不会“先选能力再发现没有工具”。
  if (options?.functionCallEnabled === false) return []
  const webSearchEnabled = options?.webSearchEnabled !== false
  const tools = [
    // 桌面控制放在最前面。部分模型在长工具列表中只会读取前部 schema，
    // 放到文件工具之后会出现“请求里有 desktop_control，但模型声称没有”。
    ...(getDesktopControlToolDefs() as unknown as unknown[]),
    // 高层“手”：模型给一个目标，客户端循环观察、规划、执行并验证。
    // 之前执行器支持 computer_use，但 schema 没有注册，模型永远看不到它。
    COMPUTER_USE_TOOL as unknown,
    // 客户端界面操作：真正把侧边浏览器 / 侧栏 / 页面摆到用户眼前。
    // 只有对话页挂载、注册了渲染层回调时才下发。
    ...(getClientUiToolDefs() as unknown[]),
    ...(isBrowserAvailable()
      ? (BROWSER_TOOLS as unknown as unknown[])
      : []),
    ...(WEB_TOOLS as unknown as unknown[]),
    ...(getDesktopToolDefs() as unknown as unknown[]),
    ...(getTerminalToolDefs() as unknown as unknown[]),
    ...(getWechatGatewayToolDefs() as unknown as unknown[]),
    ...(getClientActionToolDefs() as unknown as unknown[]),
    // 自建工具：缺什么就造一个，创建后本轮即可调用。
    ...(getToolBuilderToolDefs() as unknown[]),
    ...(getVoiceToolDefs() as unknown as unknown[]),
    ...(INTERACTION_TOOLS as unknown as unknown[]),
    // 通用执行层：常驻。任何任务都可以写成脚本跑掉，
    // 不因为它没命中关键词就去开浏览器点后台。
    ...(getTaskRunnerToolDefs() as unknown[]),
    // 出图：通用图片创作 + 角色本人照片。
    ...(getImageToolDefs() as unknown[]),
    ...(getVideoToolDefs() as unknown[]),
    // 素材库浏览：模型的衣柜，查看和选择素材库中的图片名称
    ...(getWardrobeToolDefs() as unknown[]),
    // 资料查询：用户档案 / 系统信息，按需调接口
    ...(getApiToolDefs() as unknown[]),
    // 本地设定修改：只写这台机器的 SOUL.md，不动服务器上的角色设定
    ...(getSoulToolDefs() as unknown[]),
    // 串门：投一句带署名的留言到对方那边，不冒充她说话
    ...(getVisitToolDefs() as unknown[]),
    // 技能脚本执行：常驻，技能说明里写了“运行脚本”时才用得上
    SKILL_SCRIPT_TOOL as unknown,
    // 渐进式能力目录：不再一股脑下发全部 schema，改为
    //   list_capabilities（有哪些组）→ load_capability（展开该组）→ 真实工具
    // LOAD_SKILL_TOOL 支持 references/ 子文件，是 Skill 的唯一加载入口。
    LIST_CAPABILITIES_TOOL as unknown,
    LOAD_CAPABILITY_TOOL as unknown,
    LOAD_SKILL_TOOL as unknown,
    // 任务编排：把多步目标登记成可追踪、可验证的任务。
    // 服务端只在 task 轮保留它（闲聊轮会被裁掉），这里照常上报。
    PLAN_TASK_TOOL as unknown,
    ...getCustomToolDefinitions(),
  ]

  // 联网查询关闭时先剔掉检索类工具，再做权限过滤；
  // 服务端 chat 里还会按同一个开关再裁一次，两边口径一致。
  const available = webSearchEnabled
    ? tools
    : tools.filter((tool) => !WEB_RETRIEVAL_TOOL_NAMES.has(toolName(tool)))

  // 执行优先：与“最大权限/完全访问”等价地放行全部工具，不让角色级
  // 单项开关把执行工具从 schema 里裁掉（裁掉后模型根本调不了）。
  if (options?.executionFirst) return available

  // 插件是否可用由服务端注册表和 Agent 权限决定。
  if (!agentId) return available
  const permissions = getAgentSystemPermissions(agentId, conversationId)
  return available.filter((tool) => {
    const permission = permissionForTool(toolName(tool))
    return !permission || permissions[permission]
  })
}





