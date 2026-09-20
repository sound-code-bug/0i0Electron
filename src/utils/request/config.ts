import type { DuplicateStrategy } from './types'
import { DEFAULT_ERROR_MESSAGES, type ErrorMessages } from './error'

/**
 * 全局请求配置。
 *
 * - baseURL 优先读取环境变量 `VITE_API_BASE_URL`（不同环境通过 .env.development / .env.production 切换），
 *   未配置时回退为相对路径 `/api`（配合 Vite dev 代理或 Electron 主进程转发）。
 * - timeout 优先读取 `VITE_REQUEST_TIMEOUT`（毫秒），默认 15 秒。
 */
export interface RequestConfig {
  baseURL: string
  timeout: number
  headers: Record<string, string>
  duplicateStrategy: DuplicateStrategy
  /** 各错误分类的默认提示文案（可通过 setRequestConfig 局部覆盖） */
  messages: ErrorMessages
}

export const defaultConfig: RequestConfig = {
  baseURL: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/Api',
  timeout: Number(import.meta.env.VITE_REQUEST_TIMEOUT ?? 15000),
  headers: {
    'Content-Type': 'application/json',
  },
  duplicateStrategy: 'cancel-new',
  messages: { ...DEFAULT_ERROR_MESSAGES },
}

let currentConfig: RequestConfig = { ...defaultConfig, headers: { ...defaultConfig.headers } }

/** 读取当前全局配置 */
export function getRequestConfig(): Readonly<RequestConfig> {
  return currentConfig
}

/** 运行时动态覆盖全局配置（局部合并，例如用户切换环境后调用 setBaseURL） */
export function setRequestConfig(partial: Partial<RequestConfig>): void {
  currentConfig = {
    ...currentConfig,
    ...partial,
    headers: { ...currentConfig.headers, ...(partial.headers ?? {}) },
    messages: { ...currentConfig.messages, ...(partial.messages ?? {}) },
  }
}

/** 动态切换接口地址（等价于 setRequestConfig({ baseURL })） */
export function setBaseURL(url: string): void {
  setRequestConfig({ baseURL: url })
}
