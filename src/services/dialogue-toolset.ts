import { BROWSER_TOOLS, isBrowserAvailable, isBrowserSidebarActive } from '@/services/browser-tools'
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
import { getTaskRunnerToolDefs } from '@/services/task-runner-tools'
import { getImageToolDefs } from '@/services/image-tools'
import { getApiToolDefs } from '@/services/api-tool'
import { getSoulToolDefs } from '@/services/soul-tools'
import { getVisitToolDefs } from '@/services/visit-tools'

/**
 * 按需下发工具定义。
 *
 * 背景：33 个工具的 JSON schema 约 1.56 万字符（≈1 万 tokens），
 * 而日常聊天一个都用不到。每轮都全量下发会让 prompt 体积翻三倍，
 * 首包延迟和成本都跟着涨。
 *
 * 策略：核心工具（交互、记忆、技能）始终下发；
 * 浏览器 / 桌面 / 终端 / 定时任务 / 摄像头 按本轮用户消息的意图附加。
 */
interface ToolGroup {
  /** 组名，仅用于调试 */
  name: string
  /** 判断某个工具是否属于该组 */
  match: (toolName: string) => boolean
  /** 用户消息命中这些词才附带该组 */
  triggers: RegExp
}

const GROUPS: ToolGroup[] = [
  {
    name: 'browser',
    match: (name) =>
      name.startsWith('browser_') ||
      name === 'open_webpage' ||
      name === 'open_desktop_browser',
    triggers:
      // 只保留「需要操作页面」的词。查询类词（搜索/最新/天气…）不拉整套自动化，
      // 它们靠常驻的 browser_search / browser_read / open_webpage 就够。
      /浏览器|网页|网站|网址|链接|打开.*(网|站|页面)|登录|扫码|验证码|点击|填写|提交|评论区|弹幕/i,
  },
  {
    name: 'desktop',
    match: (name) => name.startsWith('desktop_'),
    triggers:
      /文件|文件夹|目录|桌面|截图|文档|表格|图片|照片|pdf|word|excel|本地|硬盘|磁盘|打开|启动|运行|程序|软件|应用|快捷方式|安装|卸载|关掉|退出/i,
  },
  {
    name: 'terminal',
    match: (name) => name === 'terminal_exec',
    triggers:
      /\b终端\b|命令行|\bshell\b|\bcmd\b|\bgit\b|\bnpm\b|\bpnpm\b|\bpython\b|\bnode\b|\bcurl\b|编译|构建|运行脚本|执行命令/i,
  },
  {
    name: 'schedule',
    match: (name) =>
      name === 'create_scheduled_task' ||
      name === 'list_scheduled_tasks' ||
      name === 'resolve_scheduled_task' ||
      name === 'send_proactive_message',
    triggers: /提醒|定时|日程|计划|每天|每周|明天|后天|待办|闹钟|几点/,
  },
  {
    name: 'camera',
    match: (name) => name === 'camera_look',
    triggers: /摄像头|看看我|看一眼|拍一张|镜头/,
  },
]

/** 工具名：兼容各种 tool 结构 */
function toolName(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '') : ''
}

/**
 * 粘性工具组：一旦用过某组工具，本次会话后续请求继续带着它。
 *
 * 原因：用户第一次说「打开我桌面的 XX」会命中触发词，但追问
 * 「重新打开试试」「打开它」不含关键词——如果严格按当前消息过滤，
 * 模型下一轮就真的没有工具可用，只能回答「我做不到」。
 */
const stickyGroups = new Set<string>()

/** 记录一次实际调用，让对应工具组在当前会话里保持可用 */
export function markToolGroupUsed(name: string): void {
  const group = GROUPS.find((item) => item.match(name))
  if (group) stickyGroups.add(group.name)
}

/**
 * 常驻的联网搜索工具。
 *
 * 不靠站名或关键词猜用户要不要上网——「需要联网搜索」本身就是随时可能发生的事。
 * 这几个工具体积小（约 1.2k 字符），常驻比漏判划算；其余浏览器自动化仍按需下发。
 */
const ALWAYS_ON_WEB = new Set([
  'browser_search',
  'browser_read',
  'browser_wait_for',
])

export function getDialogueToolDefs(agentId?: number, userText?: string): unknown[] {
  const tools = [
    ...(isBrowserAvailable()
      ? (BROWSER_TOOLS as unknown as unknown[])
      : []),
    ...(getDesktopToolDefs() as unknown as unknown[]),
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
  ]

  // 没传文本（首轮以外的内部调用）时保持全量，避免行为回退
  const text = String(userText ?? '').trim()
  const enabled = new Set<string>(stickyGroups)
  // 侧边浏览器已经打开时，浏览器自动化工具常驻：
  // 面板都开了，就是在等 agent 自己点/输入，不该再靠这句话里的关键词去猜。
  if (isBrowserSidebarActive()) enabled.add('browser')
  for (const group of GROUPS) {
    if (group.triggers.test(text)) {
      enabled.add(group.name)
    }
  }

  const filtered = !text
    ? tools
    : tools.filter((tool) => {
        const name = toolName(tool)
        // 联网搜索工具常驻，保证任何时候都能查
        if (ALWAYS_ON_WEB.has(name)) return true
        const group = GROUPS.find((item) => item.match(name))
        // 不属于任何分组的都是核心工具，始终下发
        return !group || enabled.has(group.name)
      })

  if (!agentId) return filtered
  const permissions = getAgentSystemPermissions(agentId)
  return filtered.filter((tool) => {
    const permission = permissionForTool(toolName(tool))
    return !permission || permissions[permission]
  })
}





