import type { AxiosError } from 'axios'
import type { ApiResponse } from './types'

/**
 * 判断是否为 axios 错误。
 * 注意：不使用 `instanceof AxiosError` —— 在 vite/vitest 等 ESM 环境下，
 * axios 的 ESM 与 CJS 构建可能产生两份类定义导致 instanceof 失效，
 * 因此改为基于 `isAxiosError` 属性的 duck-typing 判断（与 axios 官方 isAxiosError 一致）。
 */
function isAxiosErrorValue(error: unknown): error is AxiosError {
  if (typeof error !== 'object' || error === null) return false
  return (error as { isAxiosError?: unknown }).isAxiosError === true
}

/** 判断是否为取消错误（axios 取消错误的标志为 __CANCEL__ 或 ERR_CANCELED） */
function isCancelErrorValue(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const value = error as { __CANCEL__?: boolean; code?: string }
  return value.__CANCEL__ === true || value.code === 'ERR_CANCELED'
}

/**
 * 错误分类：统一将各种来源的错误归为以下枚举，
 * 业务侧可通过 `error.kind` 精确判断错误类型。
 */
export enum ErrorKind {
  /** HTTP 200 但业务 code !== 0 */
  Business = 'business',
  /** 401 未授权（自动清除 token 并跳转登录页） */
  Unauthorized = 'unauthorized',
  /** 403 权限不足 */
  Forbidden = 'forbidden',
  /** 404 资源不存在 */
  NotFound = 'not_found',
  /** 5xx 服务器错误（兜底） */
  Server = 'server',
  /** 请求超时 */
  Timeout = 'timeout',
  /** 网络异常（无响应 / 断网 / DNS 等） */
  Network = 'network',
  /** 请求被取消（用户主动取消或重复请求拦截） */
  Canceled = 'canceled',
  /** 重复请求被拦截（策略为 cancel-new 时抛出） */
  Duplicate = 'duplicate',
  /** 未识别错误 */
  Unknown = 'unknown',
}

/** 各错误分类的默认提示文案 */
export type ErrorMessages = Record<ErrorKind, string>

export const AUTH_EXPIRED_MESSAGE = '登录已失效，请重新登录'

export const DEFAULT_ERROR_MESSAGES: ErrorMessages = {
  [ErrorKind.Business]: '请求失败，请稍后重试',
  [ErrorKind.Unauthorized]: AUTH_EXPIRED_MESSAGE,
  [ErrorKind.Forbidden]: '权限不足，无法执行此操作',
  [ErrorKind.NotFound]: '请求的资源不存在',
  [ErrorKind.Server]: '服务器开小差了，请稍后重试',
  [ErrorKind.Timeout]: '请求超时，请检查网络后重试',
  [ErrorKind.Network]: '网络异常，请检查网络连接',
  [ErrorKind.Canceled]: '请求已取消',
  [ErrorKind.Duplicate]: '请求处理中，请勿重复提交',
  [ErrorKind.Unknown]: '发生未知错误，请稍后重试',
}

/**
 * 统一错误对象：业务代码中捕获到的一律为 RequestError（可能 reject 时包裹）。
 * 相比原生 AxiosError 增加了分类字段 kind，便于精确处理。
 */
export class RequestError<T = unknown> extends Error {
  readonly kind: ErrorKind
  /** HTTP 状态码（业务错误时可能为 undefined） */
  readonly status?: number
  /** 业务错误码（code !== 0 时的 code；HTTP 层错误时为状态码或字符串 code） */
  readonly code: number | string
  /** 业务错误时透出的响应数据（便于表单回显等场景） */
  readonly data?: T
  /** 原始错误对象（AxiosError 等），便于排查 */
  readonly raw?: unknown

  constructor(options: {
    kind: ErrorKind
    message: string
    status?: number
    code?: number | string
    data?: T
    raw?: unknown
  }) {
    super(options.message)
    this.name = 'RequestError'
    this.kind = options.kind
    this.status = options.status
    this.code = options.code ?? ''
    this.data = options.data
    this.raw = options.raw
  }
}

/** 判断是否为统一封装的 RequestError */
export function isRequestError(error: unknown): error is RequestError {
  return error instanceof RequestError
}

const AUTH_EXPIRED_MESSAGE_PATTERN =
  /(token|令牌|登录).{0,16}(无效|过期|失效|expired|invalid)|((无效|过期|失效|expired|invalid).{0,16}(token|令牌))|未登录|请先登录|unauthenticated|unauthorized/i

/** info/message 是否明确表示登录凭证已失效（后端可能以 HTTP 200 包装返回）。 */
export function isAuthExpiredMessage(message: unknown): boolean {
  return typeof message === 'string' && AUTH_EXPIRED_MESSAGE_PATTERN.test(message)
}

/**
 * 判断响应体是否为登录失效：兼容 HTTP 401，以及后端 { status: 401, info }
 * / { code: 401, message } 这类 HTTP 200 包装。只看 status/code 与
 * info/message，不把普通业务失败误判为登出。
 */
export function isAuthExpiredPayload(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false
  const body = payload as {
    status?: unknown
    code?: unknown
    info?: unknown
    message?: unknown
  }
  if (Number(body.status) === 401 || Number(body.code) === 401) return true
  return isAuthExpiredMessage(body.info) || isAuthExpiredMessage(body.message)
}

const HTTP_KIND_MAP: Record<number, ErrorKind> = {
  401: ErrorKind.Unauthorized,
  403: ErrorKind.Forbidden,
  404: ErrorKind.NotFound,
}

/** 将任意错误（AxiosError / RequestError / 其他）归一化为 RequestError */
export function toRequestError<T = unknown>(error: unknown): RequestError<T> {
  // 已是统一错误对象（如重复请求拦截主动抛出）→ 直接透传
  if (isRequestError(error)) return error as RequestError<T>

  // 请求被取消（__CANCEL__ / ERR_CANCELED 标志，可能不是 AxiosError 而是普通 Error）
  if (isCancelErrorValue(error)) {
    return new RequestError<T>({
      kind: ErrorKind.Canceled,
      message: DEFAULT_ERROR_MESSAGES[ErrorKind.Canceled],
      code: 'ERR_CANCELED',
      raw: error,
    })
  }

  if (!isAxiosErrorValue(error)) {
    return new RequestError<T>({
      kind: ErrorKind.Unknown,
      message: error instanceof Error ? error.message : DEFAULT_ERROR_MESSAGES[ErrorKind.Unknown],
      raw: error,
    })
  }

  const axiosError = error as AxiosError<ApiResponse<T>>
  const status = axiosError.response?.status
  // 后端实际返回 { status, info, data }：info 不在 ApiResponse 类型上，扩展类型读取
  const responseData = axiosError.response?.data as (ApiResponse<T> & { info?: string }) | undefined

  // 无响应：超时 / 网络异常
  if (!axiosError.response) {
    const kind = axiosError.code === 'ECONNABORTED' || /timeout/i.test(axiosError.message)
      ? ErrorKind.Timeout
      : ErrorKind.Network
    return new RequestError<T>({
      kind,
      message: DEFAULT_ERROR_MESSAGES[kind],
      code: axiosError.code ?? '',
      raw: axiosError,
    })
  }

  // 有响应：按 HTTP 状态码分类；后端也可能在非 401 HTTP 状态里包装
  // { status: 401, info: 'token 无效或已过期' }，同样按登录失效处理。
  const authExpired = status === 401 || isAuthExpiredPayload(responseData)
  const kind = authExpired
    ? ErrorKind.Unauthorized
    : status !== undefined
      ? (HTTP_KIND_MAP[status] ?? (status >= 500 ? ErrorKind.Server : ErrorKind.Unknown))
      : ErrorKind.Unknown

  // 优先取后端 info / message，最后回退 axios 默认消息
  const backendMsg = responseData?.info || responseData?.message
  // 登录失效统一使用固定文案，避免把后端原始 token 错误直接抛给用户
  const message =
    kind === ErrorKind.Unauthorized
      ? AUTH_EXPIRED_MESSAGE
      : (backendMsg || axiosError.message || DEFAULT_ERROR_MESSAGES[kind])

  return new RequestError<T>({
    kind,
    message,
    status: authExpired ? 401 : status,
    code: authExpired ? 401 : (responseData?.code ?? status),
    data: responseData?.data,
    raw: axiosError,
  })
}
