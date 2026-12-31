/** 客户端缓存清理 API（由 Electron preload 暴露） */
export interface CacheToolsApi {
  clear(): Promise<{ cleared: boolean; error?: string }>
  /** HTTP 缓存大小（字节）；同 window.appSettings.getCacheSize */
  size(): Promise<{ bytes: number; error?: string }>
}
