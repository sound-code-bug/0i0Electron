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
import { getAvatarToolDefs } from '@/services/avatar-tools'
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
 * 不存在另一条能力预路由来替它选择插件；工具选择全部由模型在 agent 循环中决定。
 */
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
    // 语音/音色（speak_text、adjust_voice）：只是上报进可用工具池，
    // 非常驻、首轮不下发；模型 load_capability(key="voice") 后由
    // progressive-catalog 在下一轮展开，是否调用由大模型决策。
    ...(getVoiceToolDefs() as unknown as unknown[]),
    // 专属头像覆盖（set_agent_avatar）：同上，在 media 组内按需展开，
    // 非常驻；模型 load_capability(key="media") 后下一轮才出现。
    ...(getAvatarToolDefs() as unknown as unknown[]),
    ...(INTERACTION_TOOLS as unknown as unknown[]),
    // 通用执行层：常驻。任何任务都可以写成脚本跑掉，
    // 不因为它没命中关键词就去开浏览器点后台。
    ...(getTaskRunnerToolDefs() as unknown[]),
    // 出图/视频（generate_image、generate_selfie、generate_video）：
    // 在 media 组内按需展开，非常驻、首轮不下发（见上）。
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





