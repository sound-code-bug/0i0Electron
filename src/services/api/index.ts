/**
 * 后端 API 客户端通用配置与 Mock 辅助。
 *
 * 所有以 `client/` 开头的模块均通过此文件获取统一的 baseURL 与认证 token，
 * 并可选择性地在浏览器环境使用内嵌模拟数据（后端未就绪时调试用）。
 */
import {
  setBaseURL,
  getToken,
  setToken,
  clearToken,
  setTokenKey,
  setTokenHydrationHandler,
  setTokenRefreshHandler,
  setTokenFreshnessHandler,
  setTokenRefreshFailurePolicy,
  refreshTokenOnce,
  triggerUnauthorized,
  ErrorKind,
  isRequestError,
  normalizeToken,
  isAuthExpired,
  isAuthExpiredPayload,
  AUTH_EXPIRED_MESSAGE,
  post,
} from '@/utils/request'

/** 后端 API 基地址：开发环境走 Vite proxy → http://localhost:8091/api/v1 */
const API_BASE = '/Api'

/**
 * 旧版 localStorage 明文存储键。仅用于首次启动迁移定位，迁移后立即删除，
 * 新代码绝不再往这些键写入 token（持久化走主进程 safeStorage，见
 * electron/main/auth-tokens.ts；渲染层只保留内存缓存）。
 */
const CLIENT_TOKEN_KEY = 'haoka:client_token'
const CLIENT_REFRESH_TOKEN_KEY = 'haoka:client_refresh_token'
const CLIENT_TOKEN_EXPIRES_AT_KEY = 'haoka:client_token_expires_at'
/** 旧版会话持久化键（zustand persist），旧数据里 user.token 也是明文，一并迁移 */
const LEGACY_SESSION_KEY = 'auth:session'
/** auth:session 的 user 里绝不能残留的令牌类字段（存量明文清理用） */
const PERSISTED_TOKEN_FIELDS = [
  'token',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
] as const
const REFRESH_AHEAD_MS = 5 * 60 * 1000
const REFRESH_RETRY_MS = 60 * 1000
const REFRESH_FAILURE_BACKOFF_MS = 30 * 1000
let proactiveRefreshTimer: ReturnType<typeof setTimeout> | null = null
let lastRefreshFailureRetryable = false
let lastRefreshFailureAt = 0

/** 初始化：配置 baseURL 与 token 存储键 */
export function initApiClient(): void {
  // baseURL 已在 @/utils/request 中优先读取 VITE_API_BASE_URL（本地开发为完整地址 http://localhost:8091/Api）。
  // 仅当未配置环境变量时才回退到 Vite 代理前缀 /Api，避免覆盖生产完整地址（否则 file:// 页面下
  // 相对路径 /Api 会被解析成本地文件 file:///H:/Api/... → ERR_FILE_NOT_FOUND）。
  if (!import.meta.env.VITE_API_BASE_URL) {
    setBaseURL(API_BASE)
  }
  setTokenKey(CLIENT_TOKEN_KEY)
}

// 自动初始化（模块加载时）
initApiClient()

/** 读取/写入客户端 token */
export { getToken as getClientToken, setToken as setClientToken }

export function clearClientToken(): void {
  cancelProactiveRefresh()
  clearToken({ persist: false })
  memoryExpiresAt = null
  persistSessionPartial({ accessToken: null, expiresAt: null })
}

/** refresh token / 到期时间的内存缓存（access token 缓存在 @/utils/request/token） */
let memoryRefreshToken: string | null = null
let memoryExpiresAt: number | null = null

/** 经 IPC 把令牌会话 partial 回写主进程 safeStorage 密文（fire-and-forget）。 */
function persistSessionPartial(partial: {
  accessToken?: string | null
  refreshToken?: string | null
  expiresAt?: number | null
}): void {
  try {
    void window.authTokens?.set(partial).catch(() => {
      /* 主进程加密不可用时只保留内存会话，绝不回退 localStorage 明文 */
    })
  } catch {
    /* 非 Electron 环境：令牌只活在内存里 */
  }
}

/** 读取/写入 refresh token（内存缓存 + 主进程加密持久化）。 */
export function getClientRefreshToken(): string | null {
  return memoryRefreshToken
}

export function setClientRefreshToken(token: string | null | undefined): void {
  memoryRefreshToken = normalizeToken(token)
  persistSessionPartial({ refreshToken: memoryRefreshToken })
}

export function clearClientRefreshToken(): void {
  setClientRefreshToken(null)
}

export function getClientTokenExpiresAt(): number | null {
  return memoryExpiresAt
}

function cancelProactiveRefresh(): void {
  if (proactiveRefreshTimer) clearTimeout(proactiveRefreshTimer)
  proactiveRefreshTimer = null
}

function scheduleRefreshRetry(): void {
  cancelProactiveRefresh()
  if (typeof window === 'undefined' || !getClientRefreshToken()) return
  proactiveRefreshTimer = setTimeout(() => {
    proactiveRefreshTimer = null
    void refreshTokenOnce().then((token) => {
      if (!token && lastRefreshFailureRetryable) scheduleRefreshRetry()
    })
  }, REFRESH_RETRY_MS)
}

function scheduleProactiveRefresh(): void {
  cancelProactiveRefresh()
  if (typeof window === 'undefined') return
  const expiresAt = getClientTokenExpiresAt()
  if (!expiresAt || !getToken() || !getClientRefreshToken()) return

  const run = (): void => {
    proactiveRefreshTimer = null
    void refreshTokenOnce().then((token) => {
      if (!token && lastRefreshFailureRetryable && getClientRefreshToken()) {
        proactiveRefreshTimer = setTimeout(run, REFRESH_RETRY_MS)
      }
    })
  }
  const delay = Math.max(0, expiresAt - Date.now() - REFRESH_AHEAD_MS)
  proactiveRefreshTimer = setTimeout(run, delay)
}

/**
 * 登录、注册及每次 token 轮换都走这里，保证 access/refresh/到期时间
 * 原子更新，并立即重排到期前主动续签。
 */
export function setClientAuthSession(data: {
  token: string
  refresh_token?: string
  expires_in?: number
  expires_at?: number
}): void {
  lastRefreshFailureRetryable = false
  lastRefreshFailureAt = 0
  // 统一存裸 token：线上签发/旧存储若带 Bearer 前缀，请求时不能拼成
  // Bearer Bearer …。setToken 写入新凭证同时解除登录失效锁存。
  const accessToken = normalizeToken(data.token) ?? ''
  // 先更新内存缓存，再一次性把 access/refresh/到期时间回写主进程加密存储，
  // 避免分多次 partial 写在主进程串行队列里排队、窗口关闭时只落一半。
  setToken(accessToken, { persist: false })
  memoryRefreshToken = normalizeToken(data.refresh_token)
  const expiresIn = Number(data.expires_in)
  const expiresAt = Number(data.expires_at)
  memoryExpiresAt =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? Date.now() + expiresIn * 1000
      : Number.isFinite(expiresAt) && expiresAt > 0
        ? expiresAt * 1000
        : null
  persistSessionPartial({
    accessToken,
    refreshToken: memoryRefreshToken,
    expiresAt: memoryExpiresAt,
  })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('0i0:auth-token-refreshed', {
        detail: { token: accessToken },
      }),
    )
  }
  scheduleProactiveRefresh()
}

export function clearClientAuthSession(): void {
  cancelProactiveRefresh()
  clearToken({ persist: false })
  memoryRefreshToken = null
  memoryExpiresAt = null
  try {
    void window.authTokens?.clear().catch(() => {})
  } catch {
    /* 非 Electron 环境忽略 */
  }
  // 顺带清掉可能残留的旧版明文键（迁移失败重试期间登出等场景）
  removeLegacyTokenKeys()
}


/**
 * 登出撤销：把当前 refresh token 交后端 POST /client/logout 撤销，
 * 避免本地清掉后旧 refresh token 仍可在别处换取新 access token。
 * 必须在 clearClientAuthSession 清本地令牌之前调用：同步抓取内存里的
 * access/refresh token 后 fire-and-forget 发出，失败（离线/后端异常/
 * 令牌已失效）一律忽略，绝不阻塞本地登出清理。
 * skipAuth + 显式带旧 Authorization：本地清理紧接着会清内存 token，
 * 若靠拦截器按内存注入，请求真正发出时头已被删；skipAuth 同时绕过
 * 登录失效锁存与主动续签，_skipAuthRefresh 防止 401 时递归刷新重放。
 */
export function revokeClientAuthSession(): void {
  const accessToken = normalizeToken(getToken())
  const refreshToken = memoryRefreshToken
  if (!accessToken && !refreshToken) return
  void post(
    '/client/logout',
    refreshToken ? { refresh_token: refreshToken } : undefined,
    {
      repeatable: true,
      skipAuth: true,
      skipUnauthorizedRedirect: true,
      skipErrorToast: true,
      skipReport: true,
      _skipAuthRefresh: true,
      headers: accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : undefined,
    },
  ).catch(() => {
    /* 撤销失败不阻塞本地登出清理 */
  })
}

/** ---------- 启动水合与旧明文迁移 ---------- */

interface LegacyTokens {
  accessToken: string | null
  refreshToken: string | null
  expiresAt: number | null
  /** auth:session 的 user 里是否残留令牌类明文字段（需原地清理重写） */
  sessionHasTokenFields?: boolean
}

/** 同步读取旧版 localStorage 明文（含 auth:session 里持久化的 user.token）。 */
function readLegacyTokens(): LegacyTokens {
  const empty: LegacyTokens = {
    accessToken: null,
    refreshToken: null,
    expiresAt: null,
  }
  try {
    let accessToken = localStorage.getItem(CLIENT_TOKEN_KEY)
    let sessionHasTokenFields = false
    const raw = localStorage.getItem(LEGACY_SESSION_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    const user = (
      parsed as { state?: { user?: Record<string, unknown> | null } } | null
    )?.state?.user
    if (user && typeof user === 'object') {
      sessionHasTokenFields = PERSISTED_TOKEN_FIELDS.some(
        (field) => field in user,
      )
      if (!accessToken && typeof user.token === 'string' && user.token) {
        accessToken = user.token
      }
      // 不把 user.refresh_token 当迁移来源：那是登录时展开进会话的旧值，
      // 可能已被轮换撤销；权威 refresh token 只认 safeStorage 密文与
      // 旧版 haoka:client_refresh_token 键，会话里的只清理、不使用。
    }
    const expiresAt = Number(localStorage.getItem(CLIENT_TOKEN_EXPIRES_AT_KEY))
    return {
      accessToken: accessToken || null,
      refreshToken: localStorage.getItem(CLIENT_REFRESH_TOKEN_KEY) || null,
      expiresAt:
        Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : null,
      sessionHasTokenFields,
    }
  } catch {
    return empty
  }
}

/**
 * 原地抹掉 auth:session 的 user 里残留的令牌类明文字段并重写。
 * auth:session 本身由 authStore 继续持久化（partialize 已剔除全部
 * 令牌类字段），这里只清存量旧数据，保留其余会话字段。
 */
function scrubPersistedSessionTokenFields(
  fields: readonly string[] = PERSISTED_TOKEN_FIELDS,
): void {
  try {
    const raw = localStorage.getItem(LEGACY_SESSION_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as {
      state?: { user?: Record<string, unknown> | null }
    }
    const user = parsed?.state?.user
    if (!user || typeof user !== 'object') return
    let changed = false
    for (const field of fields) {
      if (field in user) {
        delete user[field]
        changed = true
      }
    }
    if (changed) {
      localStorage.setItem(LEGACY_SESSION_KEY, JSON.stringify(parsed))
    }
  } catch {
    /* 本地存储不可用时忽略 */
  }
}

function removeLegacyTokenKeys(): void {
  try {
    localStorage.removeItem(CLIENT_TOKEN_KEY)
    localStorage.removeItem(CLIENT_REFRESH_TOKEN_KEY)
    localStorage.removeItem(CLIENT_TOKEN_EXPIRES_AT_KEY)
  } catch {
    /* 本地存储不可用时忽略 */
  }
  scrubPersistedSessionTokenFields()
}

function applySessionToMemory(session: LegacyTokens): void {
  if (session.accessToken) {
    setToken(session.accessToken, { persist: false })
  } else {
    clearToken({ persist: false })
  }
  memoryRefreshToken = normalizeToken(session.refreshToken)
  memoryExpiresAt = session.expiresAt
}

/**
 * 启动水合：优先从主进程 safeStorage 密文加载令牌进内存缓存；
 * 密文为空但旧 localStorage 有明文时先迁移进密文、成功后删除明文。
 * 迁移写失败（系统加密不可用）时保留旧明文待下次启动重试，内存里先用着，
 * 避免把已登录用户直接踢下线——这是唯一会暂时残留明文的路径。
 * 非 Electron 环境没有加密存储：旧明文加载进内存后立即删除，刷新需重登。
 */
async function hydrateAuthSession(): Promise<void> {
  // 同步段先抓旧明文：authStore 的 persist 水合可能紧接着重写 auth:session。
  const legacy = readLegacyTokens()
  const hasLegacy = Boolean(
    legacy.accessToken || legacy.refreshToken || legacy.expiresAt,
  )
  const api = typeof window !== 'undefined' ? window.authTokens : undefined

  // auth:session 里可能只残留 refresh_token/expires_* 明文（token 已被
  // partialize 剔除、旧版 haoka:* 键也早已清掉），此时 hasLegacy 为
  // false，但存量明文仍必须在启动水合时清理重写。
  const hasPersistedTokenFields = Boolean(legacy.sessionHasTokenFields)

  if (!api) {
    applySessionToMemory(legacy)
    if (hasLegacy || hasPersistedTokenFields) removeLegacyTokenKeys()
    scheduleProactiveRefresh()
    return
  }

  try {
    const stored = await api.get()
    if (stored.accessToken || stored.refreshToken) {
      applySessionToMemory(stored)
      // 密文已是权威来源，旧明文无论新旧都清掉。
      if (hasLegacy || hasPersistedTokenFields) removeLegacyTokenKeys()
    } else if (hasLegacy) {
      applySessionToMemory(legacy)
      await api.set(legacy)
      removeLegacyTokenKeys()
    } else {
      applySessionToMemory(stored)
      if (hasPersistedTokenFields) removeLegacyTokenKeys()
    }
  } catch {
    // IPC / 加密异常：先用旧明文维持登录态，保留明文待下次启动再迁移。
    // 但 auth:session 里的 refresh_token/expires_* 是登录时旧值、从不
    // 作为迁移来源，仍立即抹掉；只保留 user.token 供下次迁移重试。
    applySessionToMemory(legacy)
    scrubPersistedSessionTokenFields(
      PERSISTED_TOKEN_FIELDS.filter((field) => field !== 'token'),
    )
  }
  scheduleProactiveRefresh()
}

/** 其它窗口轮换/清除令牌后，本窗口重新从主进程密文加载内存缓存。 */
async function reloadAuthSessionFromMain(): Promise<void> {
  const api = typeof window !== 'undefined' ? window.authTokens : undefined
  if (!api) return
  try {
    applySessionToMemory(await api.get())
    scheduleProactiveRefresh()
  } catch {
    /* 加载失败保留现有内存缓存 */
  }
}

let authHydrationPromise: Promise<void> | null = null

/** 等待启动水合完成（请求拦截器、fetchUserInfo 等在读 token 前调用）。 */
export function ensureAuthSessionHydrated(): Promise<void> {
  if (!authHydrationPromise) {
    authHydrationPromise = hydrateAuthSession().catch(() => undefined)
  }
  return authHydrationPromise
}

setTokenHydrationHandler(ensureAuthSessionHydrated)
// 模块加载即启动水合，尽量赶在首个业务请求之前完成。
void ensureAuthSessionHydrated()

if (typeof window !== 'undefined') {
  try {
    window.ipcRenderer?.on('auth-tokens:changed', () => {
      void reloadAuthSessionFromMain()
    })
  } catch {
    // 订阅失败（如 preload 通道未登记）不能阻断页面渲染
  }
}

interface ClientTokenRefreshResult {
  status: number
  info: string
  data?: {
    token?: string
    refresh_token?: string
    expires_in?: number
    expires_at?: number
  }
}

/**
 * 使用 refresh token 换取新的访问令牌。
 * 旧的客户端可能只有 haoka:client_token，此时后端会在 7 天宽限期内允许续签。
 */
async function refreshClientAccessToken(): Promise<string | null> {
  await ensureAuthSessionHydrated()
  const accessToken = getToken()
  const refreshToken = getClientRefreshToken()
  if (!accessToken && !refreshToken) return null
  if (
    lastRefreshFailureRetryable
    && Date.now() - lastRefreshFailureAt < REFRESH_FAILURE_BACKOFF_MS
  ) {
    return null
  }

  try {
    const result = await post<ClientTokenRefreshResult>(
      '/client/token/refresh',
      refreshToken ? { refresh_token: refreshToken } : undefined,
      {
        repeatable: true,
        skipUnauthorizedRedirect: true,
        skipErrorToast: true,
        skipReport: true,
        _skipAuthRefresh: true,
      },
    )

    const nextToken = normalizeToken(result?.data?.token)
    if (result?.status !== 200 || !nextToken) {
      // refresh 自身返回 token 无效/过期（HTTP 401 或 200 包装）是明确失效，
      // 不可重试保留会话，否则积分轮询会一直拿旧 token 打后端。
      lastRefreshFailureRetryable =
        ![401, 403].includes(Number(result?.status)) &&
        !isAuthExpiredPayload(result)
      lastRefreshFailureAt = Date.now()
      if (lastRefreshFailureRetryable) scheduleRefreshRetry()
      return null
    }

    lastRefreshFailureRetryable = false
    lastRefreshFailureAt = 0
    setClientAuthSession({
      token: nextToken,
      // 兼容只返回新 access token 的旧后端；没有新 refresh token 时保留原值。
      refresh_token: result.data?.refresh_token ?? refreshToken ?? undefined,
      expires_in: result.data?.expires_in,
      expires_at: result.data?.expires_at,
    })
    return nextToken
  } catch (error) {
    const kind = isRequestError(error) ? error.kind : null
    lastRefreshFailureRetryable = !(
      kind === ErrorKind.Unauthorized || kind === ErrorKind.Forbidden
    )
    lastRefreshFailureAt = Date.now()
    if (lastRefreshFailureRetryable) scheduleRefreshRetry()
    return null
  }
}

async function ensureClientTokenFresh(): Promise<void> {
  await ensureAuthSessionHydrated()
  const expiresAt = getClientTokenExpiresAt()
  if (!expiresAt || !getClientRefreshToken()) return
  if (Date.now() < expiresAt - REFRESH_AHEAD_MS) return
  await refreshTokenOnce()
}

setTokenRefreshHandler(refreshClientAccessToken)
setTokenFreshnessHandler(ensureClientTokenFresh)
setTokenRefreshFailurePolicy(() => lastRefreshFailureRetryable)
scheduleProactiveRefresh()

/**
 * 带自动续签的 fetch 封装，供 SSE / 流式接口使用。
 * Axios 请求由统一响应拦截器处理；fetch 无法经过 Axios 拦截器，因此在这里
 * 同样处理 HTTP 401 与 HTTP 200 包装的 { status: 401, info: 'token…' }：
 * refresh 一次、重放一次，仍失败清 token 跳登录；登录失效锁存期间直接
 * 返回合成 401，不再发请求（停止轮询死循环），登录成功后自动恢复。
 */
export async function clientFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (isAuthExpired()) {
    return new Response(
      JSON.stringify({ status: 401, info: AUTH_EXPIRED_MESSAGE, data: null }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    )
  }
  await ensureClientTokenFresh()
  const doFetch = (): Promise<Response> => {
    const headers = new Headers(init.headers)
    // 显式声明 JSON：Laravel 只有 expectJson 时才把校验/鉴权错误回成 JSON，
    // 否则会 302 到 HTML 页面，fetch 跟随重定向后拿到 200 HTML，
    // 流式接口就会报「返回了非流式响应」这种看不出原因的错误。
    if (!headers.has('Accept')) headers.set('Accept', 'application/json')
    // 统一 Authorization: Bearer <裸token>，覆盖调用方残留的旧头；
    // 无 token 时删掉旧头，避免带失效凭证。
    const token = getToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    } else {
      headers.delete('Authorization')
    }
    return fetch(input, { ...init, headers })
  }

  const isExpiredResponse = async (response: Response): Promise<boolean> => {
    if (response.status === 401) return true
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) return false
    try {
      return isAuthExpiredPayload(await response.clone().json())
    } catch {
      return false
    }
  }

  const response = await doFetch()
  if (!(await isExpiredResponse(response))) return response

  const nextToken = await refreshTokenOnce()
  if (!nextToken) {
    if (!lastRefreshFailureRetryable) triggerUnauthorized()
    return response
  }

  const retried = await doFetch()
  if ((await isExpiredResponse(retried)) && !lastRefreshFailureRetryable) {
    triggerUnauthorized()
  }
  return retried
}

/**
 * 通用 API 响应结构（与后端统一包装约定对齐）
 * 后端返回 { code: 0, message: 'ok', data: T }
 */
export interface ApiResult<T = unknown> {
  code: number
  message: string
  data: T
}

/** 分页响应 */
export interface PaginatedData<T> {
  items: T[]
  total: number
  page: number
  perPage: number
}

/** 列表响应 */
export interface ListData<T> {
  items: T[]
  total: number
}
