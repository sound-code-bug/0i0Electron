/**
 * 微信 Botclaw 网关（iLink Bot 协议，Electron 主进程）。
 *
 * 绑定与消息收发全部在桌面端完成：
 * 二维码绑定 -> 长轮询收消息 -> 广播给渲染进程 -> 渲染进程调用 AI 后回发微信。
 *
 * 持久化文件位于 userData/wechat-gateway.json。
 */
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { trustedIpcSenderError } from './ipc-trust'

import type {
  RawWechatMessage,
  WechatBindSession,
  WechatChatInfo,
  WechatConversationMap,
  WechatMessage,
  WechatRawItem,
} from '../../src/types/wechat-gateway'

const ILINK_BASE = 'https://ilinkai.weixin.qq.com'
const GATEWAY_FILE = 'wechat-gateway.json'
const MAX_SEEN_IDS = 2000

const EMPTY_SESSION: WechatBindSession = {
  status: 'unbound',
  botToken: null,
  nickname: null,
  avatar: null,
  boundAt: null,
  qrDataUrl: null,
  qrToken: null,
  qrExpiresAt: null,
  serverManaged: false,
}

let session: WechatBindSession = { ...EMPTY_SESSION }
let conversationMap: WechatConversationMap = {}
let pollingActive = false
let pollingAbortController: AbortController | null = null
let getUpdatesBuf = ''
let lastError: string | null = null
let handlersRegistered = false

/** iLink 可能重复投递同一消息，按 message_id 去重，避免重复触发 AI 回复。 */
const seenMessageIds = new Set<string>()

/** 近期会话缓存：记录最近一条入站消息和回复 token，供主动发送定位收件人 */
const recentChats = new Map<string, WechatChatInfo>()

function rememberChat(msg: WechatMessage): void {
  if (!msg.from) return
  recentChats.set(msg.from, {
    id: msg.from,
    name: msg.from_name || msg.from,
    lastText: msg.text,
    lastTs: msg.ts,
    contextToken: msg.context_token,
  })
  if (recentChats.size > 200) {
    const oldest = [...recentChats.values()].sort((a, b) => a.lastTs - b.lastTs)[0]
    if (oldest) recentChats.delete(oldest.id)
  }
}

interface GatewayStore {
  session: WechatBindSession
  conversationMap: WechatConversationMap
  getUpdatesBuf?: string
}

function getStorePath(): string {
  return path.join(app.getPath('userData'), GATEWAY_FILE)
}

/**
 * bot_token 是账号级凭据：落盘前用 Electron safeStorage 加密
 *（Windows 走 DPAPI，绑定当前系统用户），读取时解密。
 * 参考 electron/main/message-cache.ts；系统不支持加密时不落明文。
 */
const BOT_TOKEN_CIPHER_PREFIX = 'safeStorage:v1:'

function encryptBotToken(token: string | null): string | null {
  if (!token) return null
  if (!safeStorage.isEncryptionAvailable()) {
    console.warn('[wechat] 当前系统不支持本地加密存储，bot_token 不落盘')
    return null
  }
  try {
    return `${BOT_TOKEN_CIPHER_PREFIX}${safeStorage
      .encryptString(token)
      .toString('base64')}`
  } catch (error) {
    console.warn('[wechat] bot_token 加密失败，未落盘', error)
    return null
  }
}

function decryptBotToken(value: string | null): {
  token: string | null
  legacyPlaintext: boolean
} {
  if (!value) return { token: null, legacyPlaintext: false }
  if (!value.startsWith(BOT_TOKEN_CIPHER_PREFIX)) {
    // 旧版本留下的是明文：先读进内存，下一次 saveStore 会改写成密文。
    return { token: value, legacyPlaintext: true }
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return { token: null, legacyPlaintext: false }
  }
  try {
    const encrypted = Buffer.from(
      value.slice(BOT_TOKEN_CIPHER_PREFIX.length),
      'base64',
    )
    return { token: safeStorage.decryptString(encrypted), legacyPlaintext: false }
  } catch (error) {
    console.warn('[wechat] bot_token 解密失败，需要重新绑定', error)
    return { token: null, legacyPlaintext: false }
  }
}

async function loadStore(): Promise<void> {
  try {
    const raw = await fs.readFile(getStorePath(), 'utf8')
    const data = JSON.parse(raw) as GatewayStore
    let needsMigrate = false
    if (data.session) {
      const { botToken, ...rest } = data.session
      const decrypted = decryptBotToken(
        typeof botToken === 'string' ? botToken : null,
      )
      needsMigrate = decrypted.legacyPlaintext
      session = { ...EMPTY_SESSION, ...rest, botToken: decrypted.token }
      if (session.botToken && session.status !== 'error') {
        session.status = 'confirmed'
      }
    }
    if (data.conversationMap) {
      conversationMap = { ...data.conversationMap }
    }
    if (typeof data.getUpdatesBuf === 'string') {
      getUpdatesBuf = data.getUpdatesBuf
    }
    // 旧版本明文 token：读入内存后立刻加密回写，消除磁盘上的明文。
    if (needsMigrate) void saveStore()
  } catch {
    // 文件不存在或损坏时保持空状态。
  }
}

async function saveStore(): Promise<void> {
  const data: GatewayStore = {
    // 落盘的 token 一律是密文；内存里的 session 仍是明文。
    session: { ...session, botToken: encryptBotToken(session.botToken) },
    conversationMap,
    ...(getUpdatesBuf ? { getUpdatesBuf } : {}),
  }
  const target = getStorePath()
  const tmpPath = `${target}.tmp`
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8')
  await fs.rename(tmpPath, target)
}

function getGatewayStatus() {
  return {
    bound: session.status === 'confirmed',
    nickname: session.nickname,
    avatar: session.avatar,
    polling: pollingActive,
    serverManaged: Boolean(session.serverManaged),
    error: lastError,
  }
}

/** 脱敏展示：只保留末 4 位，渲染层无法据此冒用账号。 */
function maskBotToken(token: string): string {
  if (token.length <= 8) return '***'
  return `***${token.slice(-4)}`
}

function emitMessage(msg: WechatMessage): void {
  rememberChat(msg)
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('wechat:message', msg)
  }
}

function emitStatusChange(): void {
  const status = getGatewayStatus()
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('wechat:status', status)
  }
}

function extractText(items?: WechatRawItem[]): string {
  const parts: string[] = []
  for (const item of items ?? []) {
    if (item.type === 1 || item.text_item) {
      const text = item.text_item?.text?.trim()
      if (text) parts.push(text)
    }
  }
  return parts.join('\n')
}

function normalizeRawMessage(raw: RawWechatMessage): WechatMessage | null {
  const from = raw.from_user_id ?? ''
  const text = extractText(raw.item_list)
  if (!from || !text.trim()) return null

  const itemType = (raw.item_list ?? []).find(
    (item) => typeof item.type === 'number' && item.type !== 1,
  )?.type
  const type: WechatMessage['type'] =
    itemType === 2
      ? 'image'
      : itemType === 3
        ? 'audio'
        : itemType === 5
          ? 'video'
          : itemType
            ? 'file'
            : 'text'

  return {
    id: String(
      raw.message_id ?? `${raw.seq ?? ''}:${from}:${raw.context_token ?? ''}`,
    ),
    message_id: raw.message_id,
    seq: raw.seq,
    from,
    from_user_id: from,
    from_name: '',
    to_user_id: raw.to_user_id,
    context_token: raw.context_token ?? '',
    text,
    ts: raw.create_time_ms ?? Date.now(),
    type,
  }
}

function markMessageSeen(dedupeKey: string): boolean {
  if (seenMessageIds.has(dedupeKey)) return false
  seenMessageIds.add(dedupeKey)
  if (seenMessageIds.size > MAX_SEEN_IDS) {
    const oldest = seenMessageIds.values().next().value
    if (oldest) seenMessageIds.delete(oldest)
  }
  return true
}

function randomXWechatUin(): string {
  const num = Math.floor(Math.random() * 0xffffffff) >>> 0
  return Buffer.from(String(num)).toString('base64')
}

async function iLinkFetch(
  endpoint: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    AuthorizationType: 'ilink_bot_token',
    'X-WECHAT-UIN': randomXWechatUin(),
    ...(options.headers as Record<string, string> | undefined),
  }
  if (session.botToken) {
    headers.Authorization = `Bearer ${session.botToken}`
  }
  return fetch(`${ILINK_BASE}${endpoint}`, { ...options, headers })
}

interface QrCodeResult {
  imgContent: string
  token: string
}

async function fetchQrCode(): Promise<QrCodeResult> {
  const resp = await iLinkFetch('/ilink/bot/get_bot_qrcode?bot_type=3')
  if (!resp.ok) {
    throw new Error(`获取二维码失败（${resp.status}）`)
  }
  const data = JSON.parse(await resp.text()) as Record<string, unknown>
  const token = typeof data.qrcode === 'string' ? data.qrcode : ''
  const imgContent =
    (typeof data.qrcode_img_content === 'string' && data.qrcode_img_content) ||
    (typeof data.url === 'string' && data.url) ||
    ''
  if (!imgContent) {
    throw new Error('二维码数据为空，请稍后重试')
  }
  return { imgContent, token }
}

async function pollBindStatus(): Promise<'scanned' | 'confirmed' | 'expired'> {
  if (!session.qrToken) {
    throw new Error('二维码标识缺失，请重新获取')
  }
  const resp = await iLinkFetch(
    `/ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(session.qrToken)}`,
  )
  if (!resp.ok) {
    throw new Error(`状态查询失败（${resp.status}）`)
  }
  const data = (await resp.json()) as {
    status?: string
    bot_token?: string
    nickname?: string
    avatar?: string
  }
  const status = data.status ?? ''
  if (status === 'confirmed' && data.bot_token) {
    session.botToken = data.bot_token
    session.nickname = data.nickname ?? null
    session.avatar = data.avatar ?? null
    session.boundAt = new Date().toISOString()
  }
  if (status === 'scanned') return 'scanned'
  if (status === 'confirmed') return 'confirmed'
  return 'expired'
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function longPollLoop(): Promise<void> {
  while (pollingActive && session.botToken) {
    try {
      const resp = await iLinkFetch('/ilink/bot/getupdates', {
        method: 'POST',
        body: JSON.stringify({
          get_updates_buf: getUpdatesBuf,
          base_info: { channel_version: '1.0.2' },
        }),
        signal: pollingAbortController?.signal,
      })

      if (!resp.ok) {
        if (resp.status === 401) {
          session.status = 'unbound'
          session.botToken = null
          lastError = 'bot_token 已失效，请重新绑定'
          await saveStore()
          emitStatusChange()
          pollingActive = false
          return
        }
        throw new Error(`getupdates 失败（${resp.status}）`)
      }

      const data = (await resp.json()) as {
        ret?: number
        errcode?: number
        msgs?: RawWechatMessage[]
        get_updates_buf?: string
      }
      if (
        (typeof data.ret === 'number' && data.ret !== 0) ||
        (typeof data.errcode === 'number' && data.errcode !== 0)
      ) {
        throw new Error(
          `getupdates 业务失败（ret=${data.ret ?? ''} errcode=${data.errcode ?? ''}）`,
        )
      }

      if (data.get_updates_buf) {
        getUpdatesBuf = data.get_updates_buf
        void saveStore()
      }

      for (const raw of data.msgs ?? []) {
        if (typeof raw.message_type === 'number' && raw.message_type !== 1) {
          continue
        }
        const msg = normalizeRawMessage(raw)
        if (!msg) continue
        const dedupeKey = String(
          raw.message_id ??
            `${raw.seq ?? ''}:${raw.from_user_id ?? ''}:${raw.context_token ?? ''}`,
        )
        if (!markMessageSeen(dedupeKey)) continue
        console.log('[wechat] 收到消息:', {
          id: msg.id,
          from: msg.from,
          text: msg.text.slice(0, 80),
          hasToken: Boolean(msg.context_token),
        })
        emitMessage(msg)
      }

      lastError = null
      emitStatusChange()
    } catch (error) {
      if ((error as Error).name === 'AbortError') break
      lastError = (error as Error).message
      console.error('[wechat] getupdates 错误:', lastError)
      emitStatusChange()
      await sleep(5000)
    }
  }
}

async function startPollingInternal(): Promise<void> {
  if (pollingActive || !session.botToken || session.serverManaged) return
  pollingActive = true
  pollingAbortController = new AbortController()
  emitStatusChange()
  longPollLoop().catch(() => {
    pollingActive = false
    pollingAbortController = null
    emitStatusChange()
  })
}

function stopPollingInternal(): void {
  pollingActive = false
  pollingAbortController?.abort()
  pollingAbortController = null
  emitStatusChange()
}

async function sendWechatMessage(
  to: string,
  text: string,
  contextToken = '',
): Promise<void> {
  const clientId = `botclaw-${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-6)}`
  const resp = await iLinkFetch('/ilink/bot/sendmessage', {
    method: 'POST',
    body: JSON.stringify({
      msg: {
        from_user_id: '',
        to_user_id: to,
        client_id: clientId,
        message_type: 2,
        message_state: 2,
        context_token: contextToken,
        item_list: [{ type: 1, text_item: { text } }],
      },
      base_info: { channel_version: '1.0.2' },
    }),
  })
  if (!resp.ok) {
    throw new Error(`发送消息失败（${resp.status}）`)
  }

  const raw = await resp.text()
  let data: { ret?: number; errcode?: number; message_id?: string | number } = {}
  try {
    data = raw ? (JSON.parse(raw) as typeof data) : {}
  } catch {
    // 空响应或非 JSON 响应按成功处理。
  }
  if (
    (typeof data.ret === 'number' && data.ret !== 0) ||
    (typeof data.errcode === 'number' && data.errcode !== 0)
  ) {
    throw new Error(
      `发送消息失败（ret=${data.ret ?? ''} errcode=${data.errcode ?? ''}）`,
    )
  }
  console.log('[wechat] 发送回复成功:', {
    to,
    length: text.length,
    messageId: data.message_id ?? '',
  })
}

/**
 * 微信 IPC 的发送方校验：绑定/发消息在主窗口，解绑入口也在设置窗口
 * （AccountPanel），故放行已登记的主窗口与设置窗口的主框架；
 * 凭据状态与平台绑定代理只放行主窗口。webview / 子框架 / 外部页面一律拒绝，
 * 不再只看 file:// 前缀。
 */
function wechatSenderError(
  event: Electron.IpcMainInvokeEvent,
  channel: string,
  mainOnly = false,
): string | null {
  return trustedIpcSenderError(event, channel, {
    roles: mainOnly ? ['main'] : ['main', 'settings'],
  })
}

/**
 * 平台账号关联代理：bot_token 只在主进程内拼进请求体，渲染层永远拿不到明文。
 * 渲染层只提供接口基址与自身登录 token；基址主机走白名单，
 * 防止渲染层把 bot_token 发往任意第三方（与 voice-realtime 的 apiBase 校验一致）。
 */
async function bindPlatformAccount(payload: {
  apiBase?: unknown
  authToken?: unknown
}): Promise<{
  success: boolean
  status?: number
  info?: string
  data?: { gateway_mode?: 'local' | 'server'; [key: string]: unknown }
  error?: string
}> {
  if (session.status !== 'confirmed' || !session.botToken) {
    return { success: false, error: '微信尚未绑定' }
  }
  const authToken = String(payload?.authToken ?? '').trim()
  if (!authToken) return { success: false, error: '未登录，无法关联平台账号' }
  let apiBase: URL
  try {
    apiBase = new URL(String(payload?.apiBase ?? ''))
  } catch {
    return { success: false, error: '接口地址无效' }
  }
  const host = apiBase.hostname.toLowerCase()
  const allowedHosts = new Set([
    'localhost',
    '127.0.0.1',
    '0i0.com.cn',
    ...(process.env.OIO_API_HOST ?? '')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  ])
  const isLocal = host === 'localhost' || host === '127.0.0.1'
  if (!allowedHosts.has(host) || (apiBase.protocol !== 'https:' && !(isLocal && apiBase.protocol === 'http:'))) {
    return { success: false, error: '接口地址主机不在白名单' }
  }
  const url = `${apiBase.toString().replace(/\/+$/, '')}/client/users/bind-wechat-bot`
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        bot_token: session.botToken,
        ...(session.nickname ? { nickname: session.nickname } : {}),
        ...(session.avatar ? { avatar: session.avatar } : {}),
      }),
    })
    const data = (await resp.json().catch(() => null)) as {
      status?: number
      code?: number
      info?: string
      message?: string
      data?: { gateway_mode?: 'local' | 'server'; [key: string]: unknown }
    } | null
    // 与渲染层 request 拦截器一致：HTTP 成功即返回 payload，
    // 仅标准 code/message/data 结构里 code 非 0 才算业务失败。
    if (!resp.ok || !data || (typeof data.code === 'number' && data.code !== 0)) {
      return {
        success: false,
        status: data?.status ?? resp.status,
        info: data?.info,
        error: data?.info || data?.message || `平台账号关联失败（${resp.status}）`,
      }
    }
    return { success: true, status: data.status, info: data.info, data: data.data }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '平台账号关联失败',
    }
  }
}

/**
 * 注册微信网关 IPC。只允许调用一次；主进程重启后会自动恢复本地绑定并开始收消息。
 */
export function registerWechatGatewayHandlers(): void {
  if (handlersRegistered) return
  handlersRegistered = true

  void loadStore().then(() => {
    if (
      session.status === 'confirmed' &&
      session.botToken &&
      !session.serverManaged
    ) {
      void startPollingInternal()
    }
  })

  ipcMain.handle('wechat:get-status', (event) => {
    const denied = wechatSenderError(event, 'wechat:get-status')
    if (denied) return { ...getGatewayStatus(), bound: false, error: denied }
    return getGatewayStatus()
  })

  ipcMain.handle('wechat:list-chats', (event) => {
    if (wechatSenderError(event, 'wechat:list-chats')) return []
    return [...recentChats.values()].sort((a, b) => b.lastTs - a.lastTs)
  })

  ipcMain.handle('wechat:start-bind', async (event) => {
    const denied = wechatSenderError(event, 'wechat:start-bind')
    if (denied) return { success: false, error: denied }
    try {
      session = { ...EMPTY_SESSION, status: 'pending' }
      lastError = null
      const qr = await fetchQrCode()
      session.qrDataUrl = qr.imgContent
      session.qrToken = qr.token
      session.qrExpiresAt = Date.now() + 300_000
      await saveStore()
      emitStatusChange()
      return { success: true, qrDataUrl: qr.imgContent }
    } catch (error) {
      session.status = 'error'
      session.qrDataUrl = null
      lastError = (error as Error).message
      await saveStore()
      emitStatusChange()
      return { success: false, error: lastError }
    }
  })

  ipcMain.handle('wechat:poll-status', async (event) => {
    if (wechatSenderError(event, 'wechat:poll-status')) return 'error'
    try {
      if (session.status !== 'pending' && session.status !== 'scanned') {
        return session.status
      }

      const status = await pollBindStatus()
      if (status === 'confirmed') {
        session.status = 'confirmed'
        await saveStore()
        emitStatusChange()
        if (!session.serverManaged) {
          void startPollingInternal()
        }
        return 'confirmed'
      }
      if (status === 'expired') {
        session.status = 'expired'
        await saveStore()
        emitStatusChange()
        return 'expired'
      }

      if (session.status !== 'scanned') {
        session.status = 'scanned'
        emitStatusChange()
      }
      return 'scanned'
    } catch (error) {
      lastError = (error as Error).message
      emitStatusChange()
      return 'error'
    }
  })

  ipcMain.handle('wechat:cancel-bind', async (event) => {
    const denied = wechatSenderError(event, 'wechat:cancel-bind')
    if (denied) throw new Error(denied)
    stopPollingInternal()
    session = { ...EMPTY_SESSION }
    lastError = null
    await saveStore()
    emitStatusChange()
  })

  /**
   * 绑定凭据状态：不再向渲染层返回明文 bot_token，只给绑定状态与掩码。
   * token 只在主进程使用（iLink 请求、平台关联代理 bindPlatformAccount）。
   */
  ipcMain.handle('wechat:get-bind-credentials', (event) => {
    if (wechatSenderError(event, 'wechat:get-bind-credentials', true)) {
      return null
    }
    if (session.status !== 'confirmed' || !session.botToken) return null
    return {
      connected: true,
      maskedToken: maskBotToken(session.botToken),
      nickname: session.nickname,
      avatar: session.avatar,
    }
  })

  /** 平台账号关联：主进程代理请求，bot_token 不出主进程。 */
  ipcMain.handle(
    'wechat:bind-platform-account',
    async (event, payload: { apiBase?: unknown; authToken?: unknown } = {}) => {
      const denied = wechatSenderError(
        event,
        'wechat:bind-platform-account',
        true,
      )
      if (denied) return { success: false, error: denied }
      return bindPlatformAccount(payload ?? {})
    },
  )

  ipcMain.handle('wechat:unbind', async (event) => {
    const denied = wechatSenderError(event, 'wechat:unbind')
    if (denied) throw new Error(denied)
    stopPollingInternal()
    session = { ...EMPTY_SESSION }
    conversationMap = {}
    getUpdatesBuf = ''
    lastError = null
    await saveStore()
    emitStatusChange()
  })

  ipcMain.handle('wechat:start-polling', async (event) => {
    const denied = wechatSenderError(event, 'wechat:start-polling')
    if (denied) throw new Error(denied)
    await startPollingInternal()
  })

  ipcMain.handle('wechat:stop-polling', async (event) => {
    const denied = wechatSenderError(event, 'wechat:stop-polling')
    if (denied) throw new Error(denied)
    stopPollingInternal()
  })

  ipcMain.handle('wechat:set-server-managed', async (event, enabled: boolean) => {
    const denied = wechatSenderError(event, 'wechat:set-server-managed')
    if (denied) throw new Error(denied)
    session.serverManaged = Boolean(enabled)
    if (session.serverManaged) {
      stopPollingInternal()
    }
    await saveStore()
    emitStatusChange()
    if (!session.serverManaged && session.botToken) {
      await startPollingInternal()
    }
  })

  ipcMain.handle(
    'wechat:send',
    async (event, to: string, text: string, contextToken?: string) => {
      const denied = wechatSenderError(event, 'wechat:send')
      if (denied) return { success: false, error: denied }
      try {
        await sendWechatMessage(to, text, contextToken ?? '')
        return { success: true }
      } catch (error) {
        return { success: false, error: (error as Error).message }
      }
    },
  )
}

export function getConversationMap(): WechatConversationMap {
  return conversationMap
}

export function setConversationMapping(wechatUserId: string, uuid: string): void {
  conversationMap[wechatUserId] = uuid
  void saveStore()
}

export function getSession(): WechatBindSession {
  return session
}
