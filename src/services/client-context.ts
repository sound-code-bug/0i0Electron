/** 随聊天请求上报的最小客户端事实，不包含本地文件路径或凭据。 */
import { isBrowserAvailable } from '@/services/browser-tools'
import { getConversationOutfitText } from '@/services/conversation-outfit'
import { hasClientUiBridge } from '@/services/client-ui-tools'
import { isConversationMaxPermission } from '@/services/conversation-max-permission'
import { canSendPrivateImages } from '@/services/private-image-policy'
import { isExecutionFirstMode } from '@/services/execution-first-mode'
import { getAgentSystemPermissions } from '@/services/system-permissions'
import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'

export interface ClientRuntimeContext {
  name: '0i0'
  kind: 'electron' | 'web'
  platform: string
  local_time: string
  timezone: string
  utc_offset_minutes: number
  weekday: string
  /** 客户端可见的附件基地址：用于把 attach/... 拼成模型可 fetch 的直链 */
  attach_base_url?: string
  /** 用户给当前角色设置的体型/身高，出全身照时作为硬约束 */
  body_profile?: string
  /** 角色此刻的穿着（会话级状态，换装后回写） */
  current_outfit?: string
  /** 策略层本轮判定的图片策略摘要（只读决策，Agent 只执行） */
  image_strategy?: string
  /** 当前是本次用户回合里的第几轮工具续轮（0 表示首轮），用于提示模型别把轮次耗在侦察上 */
  tool_round?: number
  /** 兼容旧协议：true 表示保留工具，允许续轮。 */
  force_final?: boolean
  /**
   * 当前请求来自独立语音通话窗口。
   *
   * 后端据此收敛回复长度、复用记忆召回、跳过思考模式和输入风控；
   * 但它不再意味着「没有工具」——通话窗同样会下发并执行工具。
   */
  voice_call?: boolean
  /**
   * 语音通话的纯聊天快速轮。
   *
   * 客户端确定性快速路径判定这轮不需要任何工具时置 true，后端据此跳过决策模型
   * 与记忆召回这两项固定开销。工具轮必须保持 false。
   */
  voice_call_fast?: boolean
  /**
   * 普通聊天的寒暄快速轮。
   *
   * 客户端用确定性规则判定「嗯」「在吗」「谢谢」这类消息才置 true，
   * 服务端据此跳过决策模型与输入风控。任何任务关键词都不会带这个标记。
   */
  casual_fast?: boolean
  /** 终端与本地工具的审批模式：full 表示完全访问，不需要逐项确认 */
  approval_mode?: 'manual' | 'auto' | 'full'
  /** 私有画面是否允许随请求发给模型（关闭时完全没有像素） */
  private_images_allowed?: boolean
  /** 当前对话是否被单独授予了最大权限 */
  max_permission?: boolean
  /**
   * 是否处于「执行优先」模式。后端据此把系统提示切成先动手后说话的
   * 执行口吻：先调工具拿到事实、持续推进直到目标完成，再给结论。
   * 老后端不认识该字段，忽略即可，不影响请求。
   */
  execution_first?: boolean
  capabilities: {
    desktop_tools: boolean
    desktop_control: boolean
    browser_tools: boolean
    terminal: boolean
    camera: boolean
    voice?: boolean
    filesystem_read: boolean
    filesystem_write: boolean
    system: boolean
    system_admin: boolean
    execute: boolean
    tasks: boolean
    memory_read: boolean
    memory_write: boolean
    proactive: boolean
    proactive_enabled: boolean
    /** 当前会话是否允许虚拟生命只读看一眼电脑屏幕 */
    virtual_life_vision: boolean
    /** 当前界面是否支持被模型直接操作（展开侧边浏览器、切面板、跳页面等） */
    client_ui: boolean
  }
}

function localIsoString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const absolute = Math.abs(offset)
  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    'T',
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`,
  ].join('')
}

/** 采集当前客户端能力，供后端在系统提示里描述可用工具。 */
export function getClientRuntimeContext(
  agentId?: number,
  proactiveEnabled = false,
  conversationId?: string | null,
  virtualLifeVisionEnabled = false,
): ClientRuntimeContext {
  const now = new Date()
  const permissions = getAgentSystemPermissions(agentId, conversationId)
  const configuredAttachBase = (
    import.meta.env.VITE_ATTACH_BASE_URL as string | undefined
  )?.trim()
  const proxyTarget = (
    import.meta.env.VITE_ATTACH_PROXY_TARGET as string | undefined
  )?.trim()
  // 给模型/脚本用的直链必须指向后端本身，而不是 Vite 页面的 5173：
  // 本地开发用 VITE_ATTACH_PROXY_TARGET 的 origin（127.0.0.1:8002），
  // 生产用配置的附件域名。页面显示图片仍走同源 /attach。
  let attachBaseUrl = ''
  if (proxyTarget) {
    try {
      attachBaseUrl = new URL(proxyTarget).origin
    } catch {
      attachBaseUrl = ''
    }
  }
  if (!attachBaseUrl && configuredAttachBase && configuredAttachBase !== '/') {
    try {
      attachBaseUrl = new URL(configuredAttachBase).origin
    } catch {
      attachBaseUrl = configuredAttachBase.replace(/\/$/, '')
    }
  }
  if (!attachBaseUrl && typeof window !== 'undefined') {
    attachBaseUrl = window.location.origin
  }
  return {
    name: '0i0',
    attach_base_url: attachBaseUrl || undefined,
    // 审批模式要让后端知道：完全访问下模型不必再调 request_user_approval，
    // 否则每次都多一轮工具往返，用户还会看到一张莫名其妙的确认卡。
    approval_mode: getTerminalApprovalMode(),
    private_images_allowed: canSendPrivateImages(),
    max_permission: isConversationMaxPermission(conversationId),
    execution_first: isExecutionFirstMode(conversationId),
    kind:
      typeof window !== 'undefined' && window.ipcRenderer ? 'electron' : 'web',
    platform:
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent
        : 'unknown',
    // 换装后的穿着：后端据此写进系统提示，避免嘴上说的和图里穿的不是一套
    current_outfit: getConversationOutfitText(conversationId) || undefined,
    local_time: localIsoString(now),
    timezone:
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    utc_offset_minutes: -now.getTimezoneOffset(),
    weekday:
      typeof Intl !== 'undefined'
        ? new Intl.DateTimeFormat('zh-CN', {
            weekday: 'long',
          }).format(now)
        : '',
    capabilities: {
      desktop_tools:
        typeof window !== 'undefined' && Boolean(window.desktopTools),
      desktop_control:
        typeof window !== 'undefined' &&
        Boolean(window.desktopControl) &&
        permissions.desktop_control,
      // 侧边浏览器除了 window.browserView，也可能通过 registerBrowserCallbacks
      // 注入。只看 window.browserView 会把真实可用的浏览器误报为不可用。
      browser_tools: isBrowserAvailable() && permissions.browser,
      terminal:
        typeof window !== 'undefined' &&
        Boolean(window.terminalTools) &&
        permissions.terminal,
      camera:
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        permissions.camera,
      voice:
        typeof window !== 'undefined' &&
        typeof globalThis.Audio === 'function' &&
        permissions.voice,
      filesystem_read: permissions.filesystem_read,
      filesystem_write: permissions.filesystem_write,
      system: permissions.system,
      system_admin: permissions.system_admin,
      execute: permissions.execute,
      tasks: permissions.tasks,
      memory_read: permissions.memory_read,
      memory_write: permissions.memory_write,
      proactive: permissions.proactive,
      proactive_enabled: proactiveEnabled,
      virtual_life_vision:
        typeof window !== 'undefined' &&
        Boolean(window.desktopControl) &&
        virtualLifeVisionEnabled,
      // 客户端界面能不能被模型直接操作：展开侧边浏览器、切面板、跳页面等
      client_ui: hasClientUiBridge(),
    },
  }
}
