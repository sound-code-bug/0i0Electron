import axios from 'axios'
import { getRequestConfig, setBaseURL, setRequestConfig } from './config'
import {
  createRequestInterceptor,
  createResponseFulfilledInterceptor,
  createResponseRejectedInterceptor,
  getPendingManager,
} from './interceptors'
import { clearToken, getToken, isAuthExpired, markAuthExpired } from './token'
import type { ApiRequestConfig } from './types'

/**
 * 全局 axios 实例：承载统一的拦截器链路。
 * 业务代码通过 http.get / http.post 亦可直接使用（自动应用拦截器）。
 */
export const http = axios.create({
  baseURL: getRequestConfig().baseURL,
  timeout: getRequestConfig().timeout,
  headers: getRequestConfig().headers,
})

/** ---------- 401 未授权处理 ---------- */

export interface UnauthorizedDetail {
  /** 失效前本地是否确有凭证：游客请求 401 不应被强制跳登录页。 */
  hadToken: boolean
}
type UnauthorizedHandler = (detail: UnauthorizedDetail) => void
const unauthorizedHandlers = new Set<UnauthorizedHandler>()
/**
 * 最近一次认证失败的时间。
 *
 * 主进程里可能同时有多个请求在跑（未读数、菜单、用户资料）。任何一个先失败都会
 * 触发登出，但其余请求可能更晚才返回 401；没有窗口期就会反复清会话、反复跳转。
 * 去重按 hadToken 分开记：游客 401 不能吞掉紧随其后的真实登录失效通知。
 */
let lastUnauthorizedAt = 0
let lastUnauthorizedHadToken: boolean | null = null
const UNAUTHORIZED_DEDUPE_MS = 3000

/**
 * 订阅 401 事件（例如登录页挂载时同步刷新用户态）。
 * 返回取消订阅函数。
 */
export function onUnauthorized(handler: UnauthorizedHandler): () => void {
  unauthorizedHandlers.add(handler)
  return () => unauthorizedHandlers.delete(handler)
}

function handleUnauthorized(): void {
  const hadToken = Boolean(getToken())
  // 先锁存再清 token：后续带凭证请求在请求层短路，停止轮询死循环；
  // 登录成功写入新 token 时锁存自动解除。
  markAuthExpired()
  clearToken()
  const now = Date.now()
  if (
    hadToken === lastUnauthorizedHadToken &&
    now - lastUnauthorizedAt < UNAUTHORIZED_DEDUPE_MS
  ) {
    return
  }
  lastUnauthorizedAt = now
  lastUnauthorizedHadToken = hadToken
  unauthorizedHandlers.forEach((fn) => fn({ hadToken }))
}

/** 供 fetch/SSE 等绕过 Axios 拦截器的链路在确认登录失效后触发统一清理。 */
export function triggerUnauthorized(): void {
  handleUnauthorized()
}

/** ---------- 401 自动续签 ---------- */

type TokenRefreshHandler = () => Promise<string | null>

let tokenRefreshHandler: TokenRefreshHandler | null = null
let tokenRefreshPromise: Promise<string | null> | null = null
type TokenFreshnessHandler = () => Promise<void>
let tokenFreshnessHandler: TokenFreshnessHandler | null = null
let preserveSessionOnRefreshFailure: () => boolean = () => false

/**
 * 注入 token 刷新实现。请求拦截器收到 401 时会调用它，并在成功后自动重放原请求。
 * 同一时刻的多个 401 共用同一个刷新 Promise，避免并发刷新和重复轮换。
 */
export function setTokenRefreshHandler(handler: TokenRefreshHandler | null): void {
  tokenRefreshHandler = handler
}

/** 注册访问令牌的主动续签检查（在正常请求发出前调用）。 */
export function setTokenFreshnessHandler(
  handler: TokenFreshnessHandler | null,
): void {
  tokenFreshnessHandler = handler
}

/**
 * 注册刷新失败判定：网络异常、5xx、限流等暂时故障不应清会话；
 * 只有 refresh token 明确无效/账号被禁用时才允许进入登出流程。
 */
export function setTokenRefreshFailurePolicy(
  handler: (() => boolean) | null,
): void {
  preserveSessionOnRefreshFailure = handler ?? (() => false)
}

async function ensureTokenFresh(): Promise<void> {
  if (!tokenFreshnessHandler) return
  await tokenFreshnessHandler().catch(() => undefined)
}

/** 获取新 token；没有注册刷新器或刷新失败时返回 null。 */
export function refreshTokenOnce(): Promise<string | null> {
  if (!tokenRefreshHandler) return Promise.resolve(null)

  if (!tokenRefreshPromise) {
    tokenRefreshPromise = Promise.resolve()
      .then(() => tokenRefreshHandler?.() ?? null)
      .catch(() => null)
      .finally(() => {
        tokenRefreshPromise = null
      })
  }

  return tokenRefreshPromise
}

/** ---------- 全局错误提示 ---------- */

export type ErrorNotifier = (message: string, error: unknown) => void

let notifier: ErrorNotifier | null = null

/**
 * 注入全局错误提示实现（例如 UI toast）。
 * 未注入时默认使用 console.warn 兜底。
 */
export function setErrorNotifier(fn: ErrorNotifier | null): void {
  notifier = fn
}

/**
 * 工具执行期间屏蔽全局错误提示。
 *
 * 工具失败属于任务过程：错误原文已经作为工具结果回传给模型，并展示在
 * 「工具执行记录」里。再弹一次全局 toast 等于同一件事报两遍，而且很多
 * 失败只是模型的一次试探（例如 computer_use 不可用时改走 desktop_act），
 * 对用户来说是无意义的红色提示。
 */
let silencedErrorToastDepth = 0

/** 当前是否处于工具执行期（错误只进执行记录，不弹提示）。 */
export function isErrorToastSilenced(): boolean {
  return silencedErrorToastDepth > 0
}

/** 在回调执行期间屏蔽全局错误提示；嵌套调用按层计数，异常也会恢复。 */
export async function withoutErrorToast<T>(task: () => Promise<T>): Promise<T> {
  silencedErrorToastDepth += 1
  try {
    return await task()
  } finally {
    silencedErrorToastDepth = Math.max(0, silencedErrorToastDepth - 1)
  }
}

function notify(message: string, error: unknown): void {
  if (silencedErrorToastDepth > 0) {
    // 仍然写控制台，排查时能看到；只是不打扰用户。
    console.warn('[request] 工具执行中的错误已静默：', message, error)
    return
  }
  if (notifier) {
    notifier(message, error)
  }
}

/** ---------- 注册拦截器 ---------- */

/** 失败重试执行器：重新走一遍拦截器链路（新 signal，避免复用已 abort 的控制器） */
function retryExecute(config: ApiRequestConfig): Promise<unknown> {
  return http.request(config)
}

http.interceptors.request.use(createRequestInterceptor())

const authExpiredOptions = {
  onUnauthorized: handleUnauthorized,
  notify,
  retry: retryExecute,
  refreshToken: refreshTokenOnce,
  preserveSessionOnRefreshFailure: () => preserveSessionOnRefreshFailure(),
}

http.interceptors.response.use(
  // 响应拦截器运行时返回提取后的 data（非 AxiosResponse），
  // 与 axios 的类型签名不一致，此处用 as never 绕过类型限制（社区标准做法）。
  // 成功分支也要处理 HTTP 200 包装的 { status: 401, info: 'token…' }。
  createResponseFulfilledInterceptor(authExpiredOptions) as never,
  createResponseRejectedInterceptor(authExpiredOptions),
)

/** ---------- 通用请求方法（泛型支持） ---------- */

/** 底层请求方法：其余方法均基于此封装 */
export async function request<T = unknown>(config: ApiRequestConfig): Promise<T> {
  // 登录/token 刷新请求自身不能再次触发主动续签，避免递归。
  if (!config.skipAuth && !config._skipAuthRefresh && !isAuthExpired()) {
    await ensureTokenFresh()
  }
  return http.request(config) as Promise<T>
}

/** GET 请求：泛型 T 为成功响应 data 的类型 */
export function get<T = unknown>(
  url: string,
  params?: Record<string, unknown>,
  config?: ApiRequestConfig,
): Promise<T> {
  return request<T>({ ...config, url, method: 'GET', params })
}

/** POST 请求 */
export function post<T = unknown>(
  url: string,
  data?: unknown,
  config?: ApiRequestConfig,
): Promise<T> {
  return request<T>({ ...config, url, method: 'POST', data })
}

/** PUT 请求 */
export function put<T = unknown>(
  url: string,
  data?: unknown,
  config?: ApiRequestConfig,
): Promise<T> {
  return request<T>({ ...config, url, method: 'PUT', data })
}

/** PATCH 请求 */
export function patch<T = unknown>(
  url: string,
  data?: unknown,
  config?: ApiRequestConfig,
): Promise<T> {
  return request<T>({ ...config, url, method: 'PATCH', data })
}

/** DELETE 请求 */
export function del<T = unknown>(
  url: string,
  config?: ApiRequestConfig,
): Promise<T> {
  return request<T>({ ...config, url, method: 'DELETE' })
}

/** ---------- 文件上传 / 下载 ---------- */

export interface UploadOptions {
  /** FormData 中文件字段名（默认 file） */
  fieldName?: string
  /** 附加表单字段（随文件一并提交） */
  formData?: Record<string, string | Blob>
  /** 上传进度回调 */
  onProgress?: (percent: number) => void
  /** 其他请求配置 */
  config?: ApiRequestConfig
}

/**
 * 文件上传：自动构造 FormData，content-type 交由 axios 自动附带 boundary。
 */
export function upload<T = unknown>(url: string, file: Blob | File, options: UploadOptions = {}): Promise<T> {
  const { fieldName = 'file', formData, onProgress, config } = options
  const { headers: configHeaders, ...requestConfig } = config ?? {}
  const form = new FormData()
  form.append(fieldName, file)
  if (formData) {
    Object.entries(formData).forEach(([key, value]) => form.append(key, value))
  }
  return request<T>({
    ...requestConfig,
    url,
    method: 'POST',
    data: form,
    // FormData 必须交给浏览器生成 multipart boundary，不能被全局 JSON Header 覆盖。
    headers: {
      ...(configHeaders ?? {}),
      'Content-Type': undefined,
    },
    onUploadProgress: onProgress
      ? (event) => {
          if (event.total) {
            onProgress(Math.round((event.loaded / event.total) * 100))
          }
        }
      : undefined,
  })
}

export interface DownloadOptions {
  /** 保存文件名（缺省时尝试从 Content-Disposition 解析） */
  fileName?: string
  /** 请求方法（默认 GET） */
  method?: 'GET' | 'POST'
  /** POST 时的请求体 */
  data?: unknown
  /** 下载进度回调（0-100） */
  onProgress?: (percent: number) => void
  /** 其他请求配置 */
  config?: ApiRequestConfig
}

function parseFileNameFromDisposition(disposition: string | undefined, fallback: string): string {
  if (!disposition) return fallback
  // 优先解析 filename*=UTF-8''xxx，其次 filename="xxx"
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim())
    } catch {
      /* ignore */
    }
  }
  const plain = disposition.match(/filename="?([^";]+)"?/i)
  return plain?.[1]?.trim() || fallback
}

/** 触发浏览器下载（a 标签 + Blob） */
export function saveBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * 文件下载：以 blob 形式请求并触发浏览器保存。
 * 内部使用 rawResponse 以读取响应头（文件名）。
 */
export async function download(
  url: string,
  params?: Record<string, unknown>,
  options: DownloadOptions = {},
): Promise<void> {
  const { fileName, method = 'GET', data, onProgress, config } = options
  const response = await request<AxiosResponseLike<Blob>>({
    url,
    method,
    params,
    data,
    responseType: 'blob',
    rawResponse: true,
    onDownloadProgress: onProgress
      ? (event) => {
          if (event.total) {
            onProgress(Math.round((event.loaded / event.total) * 100))
          }
        }
      : undefined,
    ...config,
  })

  const blob: Blob = (response as AxiosResponseLike<Blob>).data
  const disposition = (response as AxiosResponseLike<Blob>).headers?.['content-disposition'] as
    | string
    | undefined
  const resolvedName = fileName ?? parseFileNameFromDisposition(disposition, 'download.bin')
  saveBlob(blob, resolvedName)
}

/** ---------- 请求取消 ---------- */

/** 取消全部进行中的请求 */
export function cancelAll(): void {
  getPendingManager().abortAll()
}

/** 按 requestId 定向取消单个请求 */
export function cancelRequest(requestId: string): boolean {
  return getPendingManager().cancelByRequestId(requestId)
}

/** ---------- 再导出 ---------- */

export { setBaseURL, setRequestConfig, getRequestConfig }
export { resolveApiBaseURL } from './base-url'
export {
  AUTH_EXPIRED_MESSAGE,
  ErrorKind,
  RequestError,
  isAuthExpiredMessage,
  isAuthExpiredPayload,
  isRequestError,
  toRequestError,
} from './error'
export {
  setToken,
  getToken,
  clearToken,
  setTokenKey,
  getTokenKey,
  setTokenHydrationHandler,
  ensureTokenHydrated,
  normalizeToken,
  isAuthExpired,
  markAuthExpired,
  clearAuthExpired,
} from './token'
export { setErrorReporter, resetReporter, reportError } from './reporter'
export { serializeParams } from './interceptors'
export type {
  ApiResponse,
  ApiRequestConfig,
  DuplicateStrategy,
  RequestExtendConfig,
} from './types'
export type { ReportInfo } from './reporter'

/** 下载内部使用的轻量响应类型（避免对外暴露 axios 泛型细节） */
type AxiosResponseLike<T> = {
  data: T
  headers: Record<string, string | number | undefined>
}
