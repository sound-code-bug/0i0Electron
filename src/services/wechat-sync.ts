/**
 * 微信双向同步：客户端 <-> 微信 ClawBot 对话。
 *
 * - 微信 -> 客户端：由 WechatMessageRouter 监听网关消息，创建/更新会话并广播 wechat-message
 * - 客户端 -> 微信：客户端某轮对话完成后，若该会话绑定了微信用户，将 AI 回复通过网关
 *                   回发微信，实现"客户端/微信 共用一段 AI 对话"。
 *
 * 共享键：
 * - wechat-conversation-map：微信用户 id -> 会话 uuid（与 WechatMessageRouter 一致）
 * - wechat-context-map：微信用户 id -> 最近一次入站消息的 context_token（回复时回传）
 */

const CONV_MAP_KEY = 'wechat-conversation-map'
const CONTEXT_MAP_KEY = 'wechat-context-map'
const PREFERRED_CONVERSATION_KEY = 'wechat-preferred-conversation-uuid'

/**
 * 微信流式对话实时同步事件名：
 * - WECHAT_STREAM_EVENT：WechatMessageRouter 消费 /client/chat SSE 时原样转发每个事件
 *   （detail: { conversationUuid, event, payload }），App 内打开对应会话的 ChatPanel
 *   用与普通对话一致的 streamReducer 合成为流式气泡，实现"微信对话实时上屏"。
 * - WECHAT_STREAM_END：整轮结束 / 出错 / 中止时广播（detail: { conversationUuid, userContent?, error? }），
 *   消费端据此结束流式状态，并记录该轮已实时展示，防止最终整段 append 造成重复。
 */
export const WECHAT_STREAM_EVENT = 'wechat-stream-event'
export const WECHAT_STREAM_END = 'wechat-stream-end'


/**
 * 全局微信流式事件缓冲区：按会话 UUID 缓存 SSE 事件。
 *
 * 解决竞态问题：WechatMessageRouter 发起流式对话后，ChatPanel 可能尚未
 * 切换到目标会话（uuid 不匹配导致 WECHAT_STREAM_EVENT 被忽略）。
 * 这里缓存流式期间的所有事件，当 ChatPanel 挂载 / 切换 UUID 时回放缓冲，
 * 确保即使会话切换有延迟，流式气泡也能完整呈现。
 */
export interface WechatStreamEvent {
  event: string
  payload: Record<string, unknown>
}

interface WechatStreamBufferEntry {
  userContent: string
  events: WechatStreamEvent[]
  ended: boolean
}

const streamBuffers = new Map<string, WechatStreamBufferEntry>()

export function wechatStreamBufferStart(uuid: string, userContent: string): void {
  streamBuffers.set(uuid, { userContent, events: [], ended: false })
}

export function wechatStreamBufferPush(uuid: string, event: string, payload: Record<string, unknown>): void {
  const buf = streamBuffers.get(uuid)
  if (buf && !buf.ended) buf.events.push({ event, payload })
}

export function wechatStreamBufferEnd(uuid: string): void {
  const buf = streamBuffers.get(uuid)
  if (buf) buf.ended = true
}

export function wechatStreamBufferConsume(uuid: string): WechatStreamBufferEntry | null {
  const buf = streamBuffers.get(uuid)
  if (!buf || buf.events.length === 0) return null
  const snapshot: WechatStreamBufferEntry = {
    userContent: buf.userContent,
    events: [...buf.events],
    ended: buf.ended,
  }
  buf.events = []
  return snapshot
}

export function wechatStreamBufferActive(uuid: string): boolean {
  const buf = streamBuffers.get(uuid)
  return !!buf && !buf.ended
}

export function wechatStreamBufferCleanup(uuid: string): void {
  const buf = streamBuffers.get(uuid)
  if (buf?.ended) streamBuffers.delete(uuid)
}

interface ContextMap {
  [wechatUserId: string]: { token: string; ts: number }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 存储失败静默
  }
}

/** 记录某微信用户最近一次入站消息的 context_token（回发时需回传同一 token） */
export function rememberWechatContext(wechatUserId: string, token: string): void {
  if (!wechatUserId) return
  const map = readJson<ContextMap>(CONTEXT_MAP_KEY, {})
  map[wechatUserId] = { token, ts: Date.now() }
  writeJson(CONTEXT_MAP_KEY, map)
}

/** 返回所有绑定微信用户的会话 uuid 集合（用于在会话列表标识"微信来源"会话） */
export function getWechatConversationUuids(): Set<string> {
  const map = readJson<Record<string, string>>(CONV_MAP_KEY, {})
  return new Set(Object.values(map).filter((v): v is string => Boolean(v)))
}

/** 微信没有联系人专属映射时，默认使用哪个已有会话。 */
export function getWechatPreferredConversationUuid(): string {
  try {
    return String(localStorage.getItem(PREFERRED_CONVERSATION_KEY) ?? '').trim()
  } catch {
    return ''
  }
}

/**
 * 设置微信使用的会话 UUID。
 * - 传 uuid：已有微信联系人全部切到该会话，同时作为以后新联系人的默认会话。
 * - 传 null：清除默认会话和联系人映射，下一条微信消息自动创建新会话。
 */
export function setWechatConversationTarget(uuid: string | null): void {
  const target = (uuid ?? '').trim()
  try {
    if (target) localStorage.setItem(PREFERRED_CONVERSATION_KEY, target)
    else localStorage.removeItem(PREFERRED_CONVERSATION_KEY)
  } catch {
    // 存储失败静默
  }

  const convMap = readJson<Record<string, string>>(CONV_MAP_KEY, {})
  const ctxMap = readJson<Record<string, { ts: number; token: string }>>(
    CONTEXT_MAP_KEY,
    {},
  )
  const contacts = new Set([
    ...Object.keys(convMap),
    ...Object.keys(ctxMap),
  ])
  for (const contact of contacts) {
    if (target) convMap[contact] = target
    else delete convMap[contact]
  }
  writeJson(CONV_MAP_KEY, convMap)

  try {
    window.dispatchEvent(new Event('wechat-message'))
    window.dispatchEvent(new Event('storage'))
  } catch {
    // 非浏览器环境静默
  }
}

/** 根据会话 uuid 反查绑定的微信用户 id（未绑定返回 null） */
function findWechatUserByConversation(uuid: string): string | null {
  if (!uuid) return null
  const map = readJson<Record<string, string>>(CONV_MAP_KEY, {})
  for (const [userId, convUuid] of Object.entries(map)) {
    if (convUuid === uuid) return userId
  }
  return null
}

/**
 * 客户端一轮对话完成后，若当前会话绑定了微信用户，将 AI 回复回发微信。
 * 静默失败（未绑定 / 网关未连接 / 网络异常），不影响客户端正常聊天。
 */
export async function syncClientReplyToWechat(
  uuid: string,
  reply: string,
): Promise<void> {
  if (!uuid || !reply.trim()) return
  const wechatUserId = findWechatUserByConversation(uuid)
  if (!wechatUserId) return
  const gw = window.wechatGateway
  if (!gw) return
  const ctxMap = readJson<ContextMap>(CONTEXT_MAP_KEY, {})
  const token = ctxMap[wechatUserId]?.token ?? ''
  try {
    await gw.sendMessage(wechatUserId, reply.trim(), token)
    console.log('[wechat-sync] 客户端回复已回发微信:', {
      wechatUserId,
      replyLen: reply.length,
    })
  } catch {
    // 未绑定 / 网络异常等，静默失败
  }
}
