import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { buildRequestKey, PendingManager } from './cancel'
import { getRequestConfig } from './config'
import { ErrorKind, RequestError, toRequestError } from './error'
import { reportRequestError } from './reporter'
import { ensureTokenHydrated, getToken } from './token'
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
    const timestamp = Date.now()
    config.headers.set('X-Request-At', String(timestamp))
    config._requestAt = timestamp

    // 注入身份令牌
    if (!config.skipAuth) {
      const token = getToken()
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`)
        config._authToken = token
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

/** ---------- 响应拦截器（成功分支） ---------- */

/**
 * 成功响应统一处理：
 * - 标准 ApiResponse 结构：code 命中成功码 → 提取 data；否则抛出业务错误
 * - 非标准结构：原样返回（兼容未包装的接口）
 * - rawResponse: true 时返回原始 AxiosResponse（下载等场景）
 */
export function createResponseFulfilledInterceptor() {
  return (response: AxiosResponse): unknown => {
    const config = response.config as ApiRequestConfig
    cleanupPending(config)

    if (config.rawResponse) return response

    const payload: unknown = response.data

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

/** ---------- 响应拦截器（失败分支） ---------- */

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

export function createResponseRejectedInterceptor(options: ResponseRejectedOptions) {
  const {
    onUnauthorized,
    notify,
    retry,
    refreshToken,
    preserveSessionOnRefreshFailure,
    report,
  } = options

  return async (error: unknown): Promise<unknown> => {
    const axiosError = error as AxiosError
    const config = (axiosError?.config ?? {}) as ApiRequestConfig | undefined
    const requestError = toRequestError(error)

    // 重试逻辑：网络/超时/5xx 且剩余次数 > 0 → 指数退避后重发
    if (config && isRetryable(requestError.kind)) {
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

    // 401：优先刷新 token，并使用新 token 重放一次原请求。
    // 多个并发 401 会共享 refreshToken() 内部的同一个 Promise，避免重复刷新。
    if (
      config &&
      requestError.kind === ErrorKind.Unauthorized &&
      !config.skipAuth &&
      !config._skipAuthRefresh &&
      !config._authRetry
    ) {
      cleanupPending(config)

      const usedToken = config._authToken ?? ''
      const latestToken = getToken() ?? ''
      if (latestToken && usedToken && latestToken !== usedToken) {
        const next: ApiRequestConfig = {
          ...config,
          signal: undefined,
          _controller: undefined,
          _authRetry: true,
          _authToken: latestToken,
        }
        return retry(next)
      }

      const nextToken = await refreshToken()
      if (nextToken) {
        const next: ApiRequestConfig = {
          ...config,
          signal: undefined,
          _controller: undefined,
          _authRetry: true,
          _authToken: nextToken,
        }
        return retry(next)
      }
    }

    // 取消 / 重复请求拦截：静默处理（不提示、不上报）
    if (requestError.kind === ErrorKind.Canceled || requestError.kind === ErrorKind.Duplicate) {
      cleanupPending(config)
      return Promise.reject(requestError)
    }

    // 401：清除凭证并触发登录跳转（路由守卫等场景可配置跳过，自行处理）
    if (
      requestError.kind === ErrorKind.Unauthorized
      && !config?.skipUnauthorizedRedirect
      && !preserveSessionOnRefreshFailure?.()
    ) {
      onUnauthorized()
    }

    // 全局错误提示：401 只在用户主动操作（写请求）或显式 notifyUnauthorized 时显示，
    // 轮询、后台刷新等 GET 请求保持静默（requestError.message 已在 error.ts 归一化为固定文案）
    const method = (config?.method ?? 'get').toLowerCase()
    const notify401 =
      requestError.kind === ErrorKind.Unauthorized &&
      !config?.skipErrorToast &&
      (config?.notifyUnauthorized === true || method !== 'get')
    if (notify401) {
      notify(requestError.message, requestError)
    } else if (!config?.skipErrorToast && requestError.kind !== ErrorKind.Unauthorized) {
      notify(requestError.message, requestError)
    }

    // 错误上报
    if (!config?.skipReport) {
      if (report) {
        report(requestError, config)
      } else {
        reportRequestError(requestError, {
          url: config?.url,
          method: config?.method,
          requestId: config?.requestId,
        })
      }
    }

    cleanupPending(config)
    return Promise.reject(requestError)
  }
}
