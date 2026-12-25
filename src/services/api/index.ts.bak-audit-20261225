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
  setTokenRefreshHandler,
  setTokenFreshnessHandler,
  setTokenRefreshFailurePolicy,
  refreshTokenOnce,
  triggerUnauthorized,
  ErrorKind,
  isRequestError,
  post,
} from '@/utils/request'

/** 后端 API 基地址：开发环境走 Vite proxy → http://localhost:8091/api/v1 */
const API_BASE = '/Api'

/** 客户端 token 存储键（与后端 customerAuth 中间件约定一致） */
const CLIENT_TOKEN_KEY = 'haoka:client_token'
const CLIENT_REFRESH_TOKEN_KEY = 'haoka:client_refresh_token'
const CLIENT_TOKEN_EXPIRES_AT_KEY = 'haoka:client_token_expires_at'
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
  clearToken()
  setClientTokenExpiresAt(null)
}

/** 读取/写入 refresh token。 */
export function getClientRefreshToken(): string | null {
  try {
    return localStorage.getItem(CLIENT_REFRESH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setClientRefreshToken(token: string | null | undefined): void {
  try {
    if (token) {
      localStorage.setItem(CLIENT_REFRESH_TOKEN_KEY, token)
    } else {
      localStorage.removeItem(CLIENT_REFRESH_TOKEN_KEY)
    }
  } catch {
    /* 存储不可用时忽略，访问 token 刷新时仍可走旧 token 宽限续签 */
  }
}

export function clearClientRefreshToken(): void {
  setClientRefreshToken(null)
}

export function getClientTokenExpiresAt(): number | null {
  try {
    const value = Number(localStorage.getItem(CLIENT_TOKEN_EXPIRES_AT_KEY))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function setClientTokenExpiresAt(expiresAt: number | null): void {
  try {
    if (expiresAt && expiresAt > 0) {
      localStorage.setItem(CLIENT_TOKEN_EXPIRES_AT_KEY, String(Math.trunc(expiresAt)))
    } else {
      localStorage.removeItem(CLIENT_TOKEN_EXPIRES_AT_KEY)
    }
  } catch {
    // 本地存储不可用时仍可由 401 兜底刷新。
  }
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
  setToken(data.token)
  setClientRefreshToken(data.refresh_token)
  const expiresIn = Number(data.expires_in)
  const expiresAt = Number(data.expires_at)
  setClientTokenExpiresAt(
    Number.isFinite(expiresIn) && expiresIn > 0
      ? Date.now() + expiresIn * 1000
      : Number.isFinite(expiresAt) && expiresAt > 0
        ? expiresAt * 1000
        : null,
  )
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('0i0:auth-token-refreshed', {
        detail: { token: data.token },
      }),
    )
  }
  scheduleProactiveRefresh()
}

export function clearClientAuthSession(): void {
  cancelProactiveRefresh()
  clearToken()
  clearClientRefreshToken()
  setClientTokenExpiresAt(null)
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

    const nextToken = result?.data?.token
    if (result?.status !== 200 || !nextToken) {
      lastRefreshFailureRetryable = ![401, 403].includes(Number(result?.status))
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
 * Axios 请求由统一响应拦截器处理；fetch 无法经过 Axios 拦截器，因此在这里重试一次。
 */
export async function clientFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  await ensureClientTokenFresh()
  const doFetch = (): Promise<Response> => {
    const headers = new Headers(init.headers)
    // 显式声明 JSON：Laravel 只有 expectJson 时才把校验/鉴权错误回成 JSON，
    // 否则会 302 到 HTML 页面，fetch 跟随重定向后拿到 200 HTML，
    // 流式接口就会报「返回了非流式响应」这种看不出原因的错误。
    if (!headers.has('Accept')) headers.set('Accept', 'application/json')
    const token = getToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    return fetch(input, { ...init, headers })
  }

  const response = await doFetch()
  if (response.status !== 401) return response

  const nextToken = await refreshTokenOnce()
  if (!nextToken) {
    if (!lastRefreshFailureRetryable) triggerUnauthorized()
    return response
  }

  const retried = await doFetch()
  if (retried.status === 401 && !lastRefreshFailureRetryable) {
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
