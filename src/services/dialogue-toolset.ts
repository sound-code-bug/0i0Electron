import {
  BROWSER_TOOLS,
  WEB_TOOLS,
  isBrowserAvailable,
} from '@/services/browser-tools'
import { getClientActionToolDefs } from '@/services/client-action-tools'
import { getDesktopToolDefs } from '@/services/desktop-tools'
import {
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
import { getCustomToolDefinitions } from '@/services/custom-tool-registry'

export const CAPABILITY_SELECTOR_TOOL = {
  type: 'function',
  function: {
    name: 'select_capability',
    description:
      '当当前任务需要本机或平台能力时，先调用本工具选择所需插件/Skill。选择结果返回后，下一步会提供对应的实际工具；不要在没有实际工具时声称已经执行。',
    parameters: {
      type: 'object',
      properties: {
        capability_keys: {
          type: 'array',
          items: {
            type: 'string',
          },
          description:
            '任务需要的插件 Key，可选择多个；Key 由服务端插件注册表下发，纯聊天可传空数组。兼容别名 capability_groups',
        },
        capability_groups: {
          type: 'array',
          items: {
            type: 'string',
          },
          description:
            'capability_keys 的兼容别名，例如 ["desktop","terminal"]',
        },
        skill_ids: {
          type: 'array',
          items: { type: 'integer' },
          description: '需要使用的已启用 Skill ID，可选',
        },
        reason: {
          type: 'string',
          description: '一句话说明为什么选择这些能力',
        },
      },
      required: [],
    },
  },
} as const

/**
 * 构建当前客户端可用的工具目录。
 *
 * 客户端负责上报“系统插件已启用且本机可执行”的工具，后端决策模型负责
 * 选择一个插件，再把该插件的 schema 交给主模型。关键词裁剪只能留在
 * 后端路由层，不能在候选目录阶段提前删除工具。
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

export function getDialogueToolDefs(agentId?: number): unknown[] {
  const tools = [
    // 桌面控制放在最前面。部分模型在长工具列表中只会读取前部 schema，
    // 放到文件工具之后会出现“请求里有 desktop_control，但模型声称没有”。
    ...(getDesktopControlToolDefs() as unknown as unknown[]),
    CAPABILITY_SELECTOR_TOOL as unknown,
    ...(isBrowserAvailable()
      ? (BROWSER_TOOLS as unknown as unknown[])
      : []),
    ...(WEB_TOOLS as unknown as unknown[]),
    ...(getDesktopToolDefs() as unknown as unknown[]),
    ...(getTerminalToolDefs() as unknown as unknown[]),
    ...(getWechatGatewayToolDefs() as unknown as unknown[]),
    ...(getClientActionToolDefs() as unknown as unknown[]),
    ...(getVoiceToolDefs() as unknown as unknown[]),
    ...(INTERACTION_TOOLS as unknown as unknown[]),
    // 通用执行层：常驻。任何任务都可以写成脚本跑掉，
    // 不因为它没命中关键词就去开浏览器点后台。
    ...(getTaskRunnerToolDefs() as unknown[]),
    // 出图：通用图片创作 + 角色本人照片。
    ...(getImageToolDefs() as unknown[]),
    // 资料查询：用户档案 / 系统信息，按需调接口
    ...(getApiToolDefs() as unknown[]),
    // 本地设定修改：只写这台机器的 SOUL.md，不动服务器上的角色设定
    ...(getSoulToolDefs() as unknown[]),
    // 串门：投一句带署名的留言到对方那边，不冒充她说话
    ...(getVisitToolDefs() as unknown[]),
    // 技能脚本执行：常驻，技能说明里写了“运行脚本”时才用得上
    SKILL_SCRIPT_TOOL as unknown,
    LOCAL_SKILL_TOOL as unknown,
    ...getCustomToolDefinitions(),
  ]

  // 插件是否可用由服务端注册表和 Agent 权限决定。
  if (!agentId) return tools
  const permissions = getAgentSystemPermissions(agentId)
  return tools.filter((tool) => {
    const permission = permissionForTool(toolName(tool))
    return !permission || permissions[permission]
  })
}





