import { DEFAULT_ERROR_MESSAGES, ErrorKind, type RequestError } from './error'

/** 错误日志上报信息 */
export interface ReportInfo {
  kind: ErrorKind
  /** 请求地址 */
  url?: string
  /** 请求方法 */
  method?: string
  /** HTTP 状态码 */
  status?: number
  /** 错误提示（用户可见文案） */
  message: string
  /** 请求标识 */
  requestId?: string
  /** 附加上下文（业务可自行扩展） */
  payload?: unknown
  /** 发生时间戳 */
  at: number
}

/**
 * 错误上报器。默认仅 console.error 并做短时间窗口去重；
 * 可通过 setErrorReporter 替换为真实的监控上报（如 Sentry / 自研埋点）。
 */
let reporter: ((info: ReportInfo) => void) | null = null

/** 注入自定义错误上报函数（例如上报到监控平台）；传 null 恢复默认（仅 console.error） */
export function setErrorReporter(fn: ((info: ReportInfo) => void) | null): void {
  reporter = fn
}

/** 去重窗口（毫秒）：同一 url + message 在窗口内只上报一次，避免重复请求风暴刷屏 */
const DEDUPE_WINDOW_MS = 10_000
const dedupeMap = new Map<string, number>()

function dedupeKey(info: ReportInfo): string {
  return `${info.method ?? ''} ${info.url ?? ''} | ${info.message}`
}

function isDuplicate(key: string, now: number): boolean {
  const last = dedupeMap.get(key)
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return true
  dedupeMap.set(key, now)
  return false
}

/** 上报一条错误日志（已去重） */
export function reportError(info: ReportInfo): void {
  const now = info.at
  if (isDuplicate(dedupeKey(info), now)) return

  reporter?.(info)
}

/** 从 RequestError 快速构造上报信息 */
export function reportRequestError(error: RequestError, extra?: Partial<ReportInfo>): void {
  reportError({
    kind: error.kind,
    url: extra?.url,
    method: extra?.method,
    status: error.status,
    message: error.message,
    requestId: extra?.requestId,
    payload: extra?.payload,
    at: Date.now(),
  })
}

/** 测试用：清空去重缓存 */
export function resetReporter(): void {
  dedupeMap.clear()
}
