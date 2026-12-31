import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { buildRequestKey, PendingManager } from './cancel'
import { getRequestConfig } from './config'
import {
  AUTH_EXPIRED_MESSAGE,
  ErrorKind,
  RequestError,
  isAuthExpiredPayload,
  toRequestError,
} from './error'
import { reportRequestError } from './reporter'
import { ensureTokenHydrated, getToken, isAuthExpired } from './token'
import type { ApiResponse, ApiRequestConfig } from './types'

/**
 * 请求参数序列化：
 * - 数组展开为重复 key（ids=1&ids=2），避免 axios 默认的 ids[]=1
 * - 过滤 undefined / null / 空字符串
 */
export function serializeParams(
  params: Record<string, unknown> | undefined,
  prefix = '',
): string {
  if (!params) return ''
  const parts: string[] = []

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    const name = prefix ? `${prefix}[${key}]` : key

    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (item === undefined || item === null || item === '') return
        parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(item))}`)
      })
    } else if (typeof value === 'object') {
      parts.push(serializeParams(value as Record<string, unknown>, name))
    } else {
      parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
    }
  }

  return parts.join('&')
}

/** 是否为标准 ApiResponse 包装结构 */
function isStandardApiResponse(payload: unknown): payload is ApiResponse {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    typeof (payload as ApiResponse).code === 'number' &&
    'data' in payload
  )
}

/** 待处理请求管理器（模块级单例，供重复请求拦截与统一取消使用） */
const pendingManager = new PendingManager()

export function getPendingManager(): PendingManager {
  return pendingManager
}

/** 请求结束后从待处理队列移除 */
function cleanupPending(config: ApiRequestConfig | undefined): void {
  if (config?.requestKey) {
    pendingManager.remove(config.requestKey)
  }
}

/** ---------- 请求拦截器 ---------- */

/**
 * 请求发送前统一处理：
 * 1. 注入请求时间戳（日志/排查用）
 * 2. 注入 Authorization Bearer Token
 * 3. 参数序列化（数组展开、过滤空值）
 * 4. 重复请求拦截 + 登记待处理请求（支持取消）
 */
export function createRequestInterceptor() {
  return async (config: InternalAxiosRequestConfig & ApiRequestConfig) => {
    // access token 只存内存缓存，启动时经 IPC 从主进程加密存储加载；
    // 首个请求必须等水合完成，否则会误带空 token 触发 401 登出。
    if (!config.skipAuth) {
      await ensureTokenHydrated()
    }
    // 登录失效已确认（refresh 也失败）：带凭证请求直接短路，不再反复
    // 打后端。登录/刷新请求（skipAuth / _skipAuthRefresh）不受影响，
    // 登录成功写入新 token 后锁存自动解除。
    if (isAuthExpired() && !config.skipAuth && !config._skipAuthRefresh) {
      config._authExpiredBlocked = true
      const blocked = new RequestError({
        kind: ErrorKind.Unauthorized,
        message: AUTH_EXPIRED_MESSAGE,
        status: 401,
        code: 401,
      }) as RequestError & { config?: ApiRequestConfig }
      blocked.config = config
      throw blocked
    }
    const timestamp = Date.now()
    config.headers.set('X-Request-At', String(timestamp))
    config._requestAt = timestamp

    // 注入身份令牌：所有带凭证 API 请求统一 Authorization: Bearer <裸token>，
    // 覆盖调用方可能残留的旧头；无 token 时删掉旧头，避免带失效凭证。
    if (!config.skipAuth) {
      const token = getToken()
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`)
        config._authToken = token
      } else {
        config.headers.delete('Authorization')
        config._authToken = undefined
      }
    }

    // 参数序列化（为重复请求 key 与日志提供稳定形态）
    config.paramsSerializer = (params: Record<string, unknown>) => serializeParams(params)

    // 重复请求拦截
    if (config.repeatable) {
      return config
    }

    const key = buildRequestKey(config)
    const strategy = getRequestConfig().duplicateStrategy

    if (strategy === 'cancel-new' && pendingManager.has(key)) {
      throw new RequestError({
        kind: ErrorKind.Duplicate,
        message: getRequestConfig().messages[ErrorKind.Duplicate],
      })
    }

    // 创建取消控制器：外部未传 signal 时由内部接管
    const controller = new AbortController()
    const signal = (config.signal ?? controller.signal) as AbortSignal
    if (!config.signal) {
      config.signal = signal
      config._controller = controller
    }
    pendingManager.add(key, controller, config.requestId)
    config.requestKey = key

    signal.addEventListener('abort', () => pendingManager.remove(key), { once: true })

    if (strategy === 'cancel-old') {
      const aborted = pendingManager.replace(key, controller, config.requestId)
      aborted?.abort()
    }

    return config
  }
}

/** ---------- 响应拦截器 ---------- */

export interface ResponseRejectedOptions {
  /** 401 未授权处理（清 token + 跳转登录页） */
  onUnauthorized: () => void
  /** 全局错误提示（默认 console.warn，业务可替换为 UI toast） */
  notify: (message: string, error: RequestError) => void
  /** 失败重试执行器（由入口注入，避免循环依赖） */
  retry: (config: ApiRequestConfig) => Promise<unknown>
  /** 401 时获取新 token；返回 null 表示无法刷新 */
  refreshToken: () => Promise<string | null>
  /** 刷新暂时失败时是否保留当前会话（网络/5xx/限流），默认 false。 */
  preserveSessionOnRefreshFailure?: () => boolean
  /** 错误上报（默认 reporter 实现） */
  report?: (error: RequestError, config?: ApiRequestConfig) => void
}

/** 允许重试的错误类型（网络 / 超时 / 5xx） */
function isRetryable(kind: ErrorKind): boolean {
  return kind === ErrorKind.Network || kind === ErrorKind.Timeout || kind === ErrorKind.Server
}

const RETRY_BASE_MS = 300

/** 指数退避延迟：300 / 600 / 1200 ... */
function retryDelayMs(attempt: number): number {
  return RETRY_BASE_MS * 2 ** (attempt - 1)
}

/** 登录失效的统一收尾：清凭证跳转 + 提示 + 上报，然后拒绝。 */
function rejectAuthExpired(
  config: ApiRequestConfig,
  requestError: RequestError,
  options: ResponseRejectedOptions,
  preserveSession: boolean,
): Promise<never> {
  if (!config.skipUnauthorizedRedirect && !preserveSession) {
    options.onUnauthorized()
  }
  // 401 只在用户主动操作（写请求）或显式 notifyUnauthorized 时弹提示，
  // 轮询、后台刷新等 GET 请求保持静默；跳转登录页时另有明确提示。
  const method = (config.method ?? 'get').toLowerCase()
  if (
    !config.skipErrorToast &&
    (config.notifyUnauthorized === true || method !== 'get')
  ) {
    options.notify(AUTH_EXPIRED_MESSAGE, requestError)
  }
  if (!config.skipReport) {
    if (options.report) {
      options.report(requestError, config)
    } else {
      reportRequestError(requestError, {
        url: config.url,
        method: config.method,
        requestId: config.requestId,
      })
    }
  }
  cleanupPending(config)
  return Promise.reject(requestError)
}

/**
 * 登录失效统一处理（HTTP 401 与 HTTP 200 包装 { status: 401, info } 共用）：
 * 先 refresh 一次（并发共享同一 Promise），成功后用新 token 重放原请求一次；
 * 仍失败则清 token 并触发登录跳转。刷新因网络/5xx 等暂时失败时保留会话，
 * 不误踢用户。已用新 token 重放过仍 401 的，不再 refresh，直接登出。
 */
async function handleAuthExpired(
  config: ApiRequestConfig,
  requestError: RequestError,
  options: ResponseRejectedOptions,
): Promise<unknown> {
  cleanupPending(config)

  // 游客（请求未带 token、本地也无 token）的 401 是预期响应：
  // 彻底静默——不 refresh、不清会话、不弹错、不跳转、不上报，
  // 只把错误原样拒绝给调用方。需登录页面由路由守卫整页拦截，
  // 公开页的附带请求不该打断浏览。
  if (!config._authToken && !getToken()) {
    return Promise.reject(requestError)
  }

  if (!config._authRetry) {
    const usedToken = config._authToken ?? ''
    const latestToken = getToken() ?? ''
    // 并发请求里已有别的请求完成刷新：直接用最新 token 重放，不重复 refresh。
    if (latestToken && usedToken && latestToken !== usedToken) {
      return options.retry({
        ...config,
        signal: undefined,
        _controller: undefined,
        _authRetry: true,
        _authToken: latestToken,
      })
    }

    const nextToken = await options.refreshToken()
    if (nextToken) {
      return options.retry({
        ...config,
        signal: undefined,
        _controller: undefined,
        _authRetry: true,
        _authToken: nextToken,
      })
    }
    return rejectAuthExpired(
      config,
      requestError,
      options,
      Boolean(options.preserveSessionOnRefreshFailure?.()),
    )
  }

  // 已重放过仍失效：新凭证也不被接受，明确登出，不再循环 refresh。
  return rejectAuthExpired(config, requestError, options, false)
}

/**
 * 成功响应统一处理：
 * - 后端以 HTTP 200 包装 { status: 401, info: 'token 无效或已过期' } 时，
 *   与 HTTP 401 一样先 refresh 一次、重放一次，仍失败清 token 跳登录；
 * - 标准 ApiResponse 结构：code 命中成功码 → 提取 data；否则抛出业务错误
 * - 非标准结构：原样返回（兼容未包装的接口）
 * - rawResponse: true 时返回原始 AxiosResponse（下载等场景）
 * 登录/注册/刷新自身（skipAuth / _skipAuthRefresh）的失败原样交给调用方。
 */
export function createResponseFulfilledInterceptor(
  options: ResponseRejectedOptions,
) {
  return async (response: AxiosResponse): Promise<unknown> => {
    const config = response.config as ApiRequestConfig
    cleanupPending(config)

    if (config.rawResponse) return response

    const payload: unknown = response.data

    if (
      !config.skipAuth &&
      !config._skipAuthRefresh &&
      isAuthExpiredPayload(payload)
    ) {
      const body = payload as { data?: unknown }
      return handleAuthExpired(
        config,
        new RequestError({
          kind: ErrorKind.Unauthorized,
          message: AUTH_EXPIRED_MESSAGE,
          status: 401,
          code: 401,
          data: body.data,
        }),
        options,
      )
    }

    if (config.unwrapResponse !== false && isStandardApiResponse(payload)) {
      const { code, message, data } = payload
      const successCodes = config.successCodes ?? [0]
      if (!successCodes.includes(code)) {
        throw new RequestError({
          kind: ErrorKind.Business,
          message: message || getRequestConfig().messages[ErrorKind.Business],
          status: response.status,
          code,
          data,
        })
      }
      return data
    }

    return payload
  }
}

export function createResponseRejectedInterceptor(options: ResponseRejectedOptions) {
  const { notify, retry, report } = options

  return async (error: unknown): Promise<unknown> => {
    const axiosError = error as AxiosError
    const config = (axiosError?.config ?? {}) as ApiRequestConfig
    const requestError = toRequestError(error)

    // 登录失效锁存短路：静默拒绝，不再 refresh / 跳转 / 提示 / 上报，
    // 积分轮询等后台请求不会形成重试死循环。
    if (config._authExpiredBlocked) {
      cleanupPending(config)
      return Promise.reject(requestError)
    }

    // 重试逻辑：网络/超时/5xx 且剩余次数 > 0 → 指数退避后重发
    if (isRetryable(requestError.kind)) {
      const maxRetry = config.retry ?? 0
      const current = config._retryCount ?? 0
      if (current < maxRetry) {
        cleanupPending(config)
        const next: ApiRequestConfig = {
          ...config,
          _retryCount: current + 1,
          signal: undefined,
          _controller: undefined,
        }
        const delay = retryDelayMs(current + 1)
        return new Promise<unknown>((resolve, reject) => {
          setTimeout(() => {
            retry(next).then(resolve, reject)
          }, delay)
        }) as Promise<never>
      }
    }

    // 登录失效（HTTP 401，或非 401 状态里包装的 token 无效/过期）：
    // refresh 一次并重放一次，仍失败清 token 跳登录。
    // 登录/注册/刷新自身不走这里，避免递归与误踢。
    if (
      requestError.kind === ErrorKind.Unauthorized &&
      !config.skipAuth &&
      !config._skipAuthRefresh
    ) {
      return handleAuthExpired(config, requestError, options)
    }

    // 取消 / 重复请求拦截：静默处理（不提示、不上报）
    if (requestError.kind === ErrorKind.Canceled || requestError.kind === ErrorKind.Duplicate) {
      cleanupPending(config)
      return Promise.reject(requestError)
    }

    // 全局错误提示：登录类请求（skipAuth）的失败由表单自行提示，不重复弹。
    if (!config.skipErrorToast && requestError.kind !== ErrorKind.Unauthorized) {
      notify(requestError.message, requestError)
    }

    // 错误上报
    if (!config.skipReport) {
      if (report) {
        report(requestError, config)
      } else {
        reportRequestError(requestError, {
          url: config.url,
          method: config.method,
          requestId: config.requestId,
        })
      }
    }

    cleanupPending(config)
    return Promise.reject(requestError)
  }
}
