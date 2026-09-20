import type { ApiRequestConfig } from './types'

/** 待处理请求的登记信息 */
interface PendingEntry {
  controller: AbortController
  requestId?: string
}

/**
 * 待处理请求管理器：
 * - 记录进行中的请求（key → AbortController），用于重复请求拦截与统一取消
 * - 通过 AbortController 实现请求取消（axios 1.x 推荐方式）
 */
export class PendingManager {
  private readonly map = new Map<string, PendingEntry>()

  /** 当前挂起的请求数 */
  get size(): number {
    return this.map.size
  }

  has(key: string): boolean {
    return this.map.has(key)
  }

  get(key: string): AbortController | undefined {
    return this.map.get(key)?.controller
  }

  add(key: string, controller: AbortController, requestId?: string): void {
    this.map.set(key, { controller, requestId })
  }

  remove(key: string): void {
    this.map.delete(key)
  }

  /** 获取并移除指定 key 的控制器 */
  take(key: string): AbortController | undefined {
    const entry = this.map.get(key)
    this.map.delete(key)
    return entry?.controller
  }

  /**
   * 取消旧请求并登记新请求（策略 cancel-old）。
   * 返回被取消的旧控制器，不存在则返回 undefined。
   */
  replace(key: string, controller: AbortController, requestId?: string): AbortController | undefined {
    const old = this.map.get(key)?.controller
    this.map.set(key, { controller, requestId })
    return old
  }

  /** 按 requestId 定向取消请求 */
  cancelByRequestId(requestId: string): boolean {
    let aborted = false
    this.map.forEach((entry, key) => {
      if (entry.requestId === requestId) {
        entry.controller.abort()
        this.map.delete(key)
        aborted = true
      }
    })
    return aborted
  }

  /** 取消全部进行中的请求 */
  abortAll(): void {
    this.map.forEach((entry) => entry.controller.abort())
    this.map.clear()
  }

  /** 清空登记（不触发 abort，用于测试重置） */
  clear(): void {
    this.map.clear()
  }
}

/**
 * 生成重复请求指纹 key。
 * 默认取 method + url + 序列化后的 params/data；可通过 config.requestKey 显式指定。
 */
export function buildRequestKey(config: ApiRequestConfig): string {
  if (config.requestKey) return config.requestKey

  const method = (config.method ?? 'get').toUpperCase()
  const url = config.url ?? ''
  const params = safeStringify(config.params)
  const data = safeStringify(config.data)
  return `${method} ${url} ${params} ${data}`
}

function safeStringify(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  try {
    return typeof value === 'string' ? value : JSON.stringify(value)
  } catch {
    return String(value)
  }
}
