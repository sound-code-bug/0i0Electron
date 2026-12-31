import type { IncomingMessage, NotifyPayload, NotifyResult } from '@/types/notification'
import { useNotificationStore, type NotificationType } from '@/stores/notificationStore'
import { createClientNotification } from '@/services/api/client-notifications'

/** 与 useSettings 中 AppSettings 保持一致的通知相关字段 */
interface NotificationSettings {
  notifications: boolean
  sound: boolean
  storyPush: boolean
  messagePreview: boolean
}

const SETTINGS_KEY = 'app-settings'

/** 根据消息来源 / 路由映射通知中心类型 */
function resolveNotificationType(message: IncomingMessage): NotificationType {
  const route = message.route ?? ''
  if (route.startsWith('/dialogue') || route.startsWith('/chat/characters') || route.startsWith('/scenes')) return 'dialogue'
  if (route.startsWith('/recharge')) return 'recharge'
  if (message.source.includes('角色') || message.source.includes('创作') || message.source.includes('Agent')) return 'agent'
  return 'system'
}

/** 读取已持久化的通知设置（localStorage），缺失字段回退默认值 */
export function readNotificationSettings(): NotificationSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<NotificationSettings>) : {}
    return {
      notifications: parsed.notifications ?? true,
      sound: parsed.sound ?? false,
      storyPush: parsed.storyPush ?? true,
      messagePreview: parsed.messagePreview ?? true,
    }
  } catch {
    return {
      notifications: true,
      sound: false,
      storyPush: true,
      messagePreview: true,
    }
  }
}

/** 是否剧情类消息（受「剧情更新推送」开关控制，两条通知路共用同一判定） */
function isStoryNotification(message: IncomingMessage): boolean {
  return Boolean(
    message.route?.startsWith('/scenes') ||
      message.source.includes('剧情') ||
      message.source.includes('角色'),
  )
}

/** 解析原始消息，提取标题 / 内容 / 来源（解析失败返回 null） */
export function parseIncomingMessage(raw: unknown): IncomingMessage | null {
  if (typeof raw !== 'object' || raw === null) return null
  const {
    title,
    body,
    source,
    route,
    conversationId,
    agentId,
    interactionId,
    icon,
    time,
  } = raw as Record<string, unknown>
  if (typeof title !== 'string' || !title.trim()) return null
  return {
    title: title.trim().slice(0, 50),
    body: typeof body === 'string' ? body.trim().slice(0, 4000) : '',
    source: typeof source === 'string' && source ? source : '系统通知',
    route: typeof route === 'string' ? route : undefined,
    conversationId: typeof conversationId === 'string' && conversationId ? conversationId : undefined,
    agentId: typeof agentId === 'number' && agentId > 0 ? agentId : undefined,
    interactionId:
      typeof interactionId === 'string' && interactionId
        ? interactionId
        : undefined,
    icon: typeof icon === 'string' && icon ? icon : undefined,
    time:
      typeof time === 'number' && Number.isFinite(time) && time > 0
        ? time
        : undefined,
  }
}

/**
 * 新消息处理主流程：解析 → 权限/开关校验 → 系统弹窗或应用内兜底。
 * 浏览器环境（window.notify 不存在）自动降级为应用内弹窗。
 */
export async function sendMessageNotification(
  raw: unknown,
  options: {
    force?: boolean
    inAppOnly?: boolean
    alsoInApp?: boolean
    persistent?: boolean
    /**
     * 是否写入服务端通知中心，默认写。
     * 后端已经为同一条消息建过通知时传 false，否则消息中心会出现两条同一个事件。
     */
    persist?: boolean
  } = {},
): Promise<NotifyResult> {
  const message = parseIncomingMessage(raw)
  if (!message) {
    return { ok: false, code: 'error', message: '消息格式不合法，缺少标题，已忽略' }
  }

  const settings = readNotificationSettings()
  const isStoryMessage = isStoryNotification(message)
  const notificationDesc = message.body || message.source

  // 消息中心是站内消息列表，始终记录完整内容；
  // 系统通知开关只控制桌面弹窗 / 提示音，不应让站内消息丢失。
  if (options.persist !== false) {
    void createClientNotification({
      type: resolveNotificationType(message),
      title: message.title,
      desc: notificationDesc,
      ...(message.route ? { route: message.route } : {}),
      ...(message.agentId ? { agent_id: message.agentId } : {}),
      ...(message.conversationId
        ? { conversation_uuid: message.conversationId }
        : {}),
    }).catch(() => {})
  }

  useNotificationStore.getState().addNotification({
    type: resolveNotificationType(message),
    title: message.title,
    desc: notificationDesc,
    time: message.time,
    route: message.route,
    conversationId: message.conversationId,
    agentId: message.agentId,
    interactionId: message.interactionId,
    icon: message.icon,
  })

  // 系统通知总开关 / 剧情推送开关在这一步之后才决定是否弹窗。
  if (!options.force && !settings.notifications) {
    return { ok: false, code: 'skipped', message: '消息通知已关闭，站内消息仍保留' }
  }
  if (!options.force && isStoryMessage && !settings.storyPush) {
    return { ok: false, code: 'skipped', message: '剧情更新推送已关闭，站内消息仍保留' }
  }

  const payload: NotifyPayload = {
    title: message.title,
    body: settings.messagePreview ? message.body : '你有一条新消息',
    source: message.source,
    route: message.route,
    icon: message.icon,
    // 携带会话/角色标识，点击弹窗时才能定位到对应聊天（此前在此丢失，导致只跳列表不打开会话）
    conversationId: message.conversationId,
    agentId: message.agentId,
    interactionId: message.interactionId,
    // 与"消息提示音"设置联动：关闭提示音时系统通知静音
    silent: !settings.sound,
    timeoutType: options.persistent ? 'never' : 'default',
  }

  if (options.inAppOnly || options.alsoInApp) {
    notifyFallback(payload)
  }
  if (options.inAppOnly) {
    return { ok: true, code: 'fallback', message: '已显示应用内提示' }
  }

  return deliverNotification(payload)
}

/**
 * 只展示本机通知，不重复写入服务端通知中心。
 * 用于后端已经创建通知、再通过 WebSocket 推送的定时任务等场景。
 */
export async function showLocalMessageNotification(
  raw: unknown,
  options: {
    force?: boolean
    inAppOnly?: boolean
    alsoInApp?: boolean
    persistent?: boolean
  } = {},
): Promise<NotifyResult> {
  const message = parseIncomingMessage(raw)
  if (!message) {
    return { ok: false, code: 'error', message: '消息格式不合法' }
  }
  const settings = readNotificationSettings()
  if (!options.force && !settings.notifications) {
    return { ok: false, code: 'skipped', message: '消息通知已关闭' }
  }
  // 本地通知路同样受「剧情更新推送」控制（此前漏查，关掉开关仍会弹窗）。
  if (!options.force && isStoryNotification(message) && !settings.storyPush) {
    return { ok: false, code: 'skipped', message: '剧情更新推送已关闭' }
  }
  const payload: NotifyPayload = {
    title: message.title,
    body: settings.messagePreview ? message.body : '你有一条新消息',
    source: message.source,
    route: message.route,
    icon: message.icon,
    conversationId: message.conversationId,
    agentId: message.agentId,
    silent: !settings.sound,
    timeoutType: options.persistent ? 'never' : 'default',
  }
  if (options.inAppOnly || options.alsoInApp) {
    notifyFallback(payload)
  }
  if (options.inAppOnly) {
    return { ok: true, code: 'fallback', message: '已显示应用内提示' }
  }
  return deliverNotification(payload)
}

async function deliverNotification(
  payload: NotifyPayload,
): Promise<NotifyResult> {
  // 桌面端：走 Electron 原生系统通知
  if (window.notify) {
    try {
      const supported = await window.notify.isSupported()
      if (!supported) {
        notifyFallback(payload)
        return { ok: true, code: 'fallback', message: '当前系统不支持原生通知，已改用应用内弹窗' }
      }
      const result = await window.notify.show(payload)
      if (!result.ok) {
        if (result.code === 'unsupported') {
          notifyFallback(payload)
          return { ok: true, code: 'fallback', message: '系统通知不可用，已改用应用内弹窗' }
        }
        // 进程/网络异常 → 应用内兜底 + 错误提示
        notifyFallback(payload)
        return { ok: false, code: 'error', message: result.message ?? '通知发送失败' }
      }
      return { ok: true, stacked: result.stacked, message: result.stacked ? '消息已合并为聚合通知' : '已展示系统通知' }
    } catch (err) {
      // IPC 通道异常等边界场景容错
      notifyFallback(payload)
      return { ok: false, code: 'error', message: `通知发送失败：${err instanceof Error ? err.message : String(err)}` }
    }
  }

  // 浏览器环境：应用内弹窗兜底
  notifyFallback(payload)
  return { ok: true, code: 'fallback', message: '浏览器环境，已使用应用内弹窗' }
}

/** ---------- 应用内兜底弹窗事件（供 NotificationFallback 组件订阅） ---------- */

type FallbackListener = (payload: NotifyPayload) => void
const fallbackListeners = new Set<FallbackListener>()

export function notifyFallback(payload: NotifyPayload) {
  fallbackListeners.forEach((listener) => listener(payload))
}

/** 订阅应用内兜底弹窗，返回取消订阅函数 */
export function onFallback(listener: FallbackListener): () => void {
  fallbackListeners.add(listener)
  return () => fallbackListeners.delete(listener)
}
