/**
 * 自建模型 Key 的本机存取（渲染进程接口）。
 *
 * Key 只在这台机器上，不进服务器；服务器只知道「填过没有」。
 */
export interface ModelKeysStatusEntry {
  count: number
  /** 前 3 后 4 位的摘要，用于确认「填的是哪把」 */
  preview: string
}

export interface ModelKeysApi {
  /** 取某个供应商在本机的 Key 列表（发请求时用） */
  get(providerId: number | string): Promise<string[]>
  /** 覆盖保存 */
  set(
    providerId: number | string,
    keys: string[],
  ): Promise<{ saved: boolean; count?: number; preview?: string; error?: string }>
  /** 哪些供应商在本机填过 Key */
  status(): Promise<Record<string, ModelKeysStatusEntry>>
  remove(providerId: number | string): Promise<{ removed: boolean }>
}
