import type { AxiosRequestConfig } from 'axios'

/**
 * 统一后端响应结构约定（标准包装格式）：
 * 后端应返回 `{ code, message, data }`，其中 `code === 0` 表示成功。
 * 若后端未遵循该约定，可通过 `unwrapResponse: false` 让响应原样透出。
 */
export interface ApiResponse<T = unknown> {
  code: number
  message: string
  data: T
}

/** 重复请求的拦截策略 */
export type DuplicateStrategy = 'cancel-new' | 'cancel-old' | 'ignore'

/**
 * 扩展的 axios 请求配置：在 AxiosRequestConfig 基础上增加业务控制字段。
 * 使用方式与 axios 一致，仅多出以下可选开关。
 */
export interface RequestExtendConfig extends AxiosRequestConfig {
  /** 跳过自动注入 Authorization 请求头 */
  skipAuth?: boolean
  /** 返回原始 AxiosResponse 而非提取后的 data */
  rawResponse?: boolean
  /** 错误发生时不做全局错误提示（适用于需要业务自定义提示的接口） */
  skipErrorToast?: boolean
  /** 401 未授权时强制显示全局提示（默认仅写请求显示，GET/后台请求静默） */
  notifyUnauthorized?: boolean
  /** 401 未授权时跳过全局跳转登录页（由业务自行处理，如路由守卫校验） */
  skipUnauthorizedRedirect?: boolean
  /** 错误发生时不上报日志 */
  skipReport?: boolean
  /** 失败重试次数（仅对网络错误/超时/5xx 生效，默认 0 表示不重试） */
  retry?: number
  /** 允许并发重复请求（跳过重复请求拦截） */
  repeatable?: boolean
  /** 自定义重复请求 key（默认按 method+url+params+data 计算） */
  requestKey?: string
  /** 请求标识，用于 cancelRequest(requestId) 定向取消 */
  requestId?: string
  /** 自定义业务成功状态码集合（默认仅 [0]） */
  successCodes?: number[]
  /** 响应是否解包为标准 ApiResponse（默认 true，非标准结构时原样返回） */
  unwrapResponse?: boolean
  /** 内部字段：请求时间戳（拦截器写入，日志用） */
  _requestAt?: number
  /** 内部字段：已重试次数 */
  _retryCount?: number
  /** 内部字段：拦截器创建的 AbortController（外部未传 signal 时使用） */
  _controller?: AbortController
  /** 内部字段：本次请求实际使用的 token（用于识别是否已有其他请求完成了刷新） */
  _authToken?: string
  /** 内部字段：401 后是否已经使用新 token 重试过 */
  _authRetry?: boolean
  /** 内部字段：跳过 401 自动刷新（刷新 token 请求自身使用，避免递归） */
  _skipAuthRefresh?: boolean
  /** 内部字段：登录失效锁存期间被请求层短路（静默拒绝，不再刷新/跳转） */
  _authExpiredBlocked?: boolean
}

/** 业务侧统一使用的请求配置别名 */
export type ApiRequestConfig = RequestExtendConfig
