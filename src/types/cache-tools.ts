/** 客户端缓存清理 API（由 Electron preload 暴露） */
export interface CacheToolsApi {
  clear(): Promise<{ cleared: boolean; error?: string }>
}
