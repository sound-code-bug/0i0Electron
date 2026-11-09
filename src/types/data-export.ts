/** 数据库导出：由 preload 暴露的本地保存能力 */
export interface DataExportSavePayload {
  /** 文件名（带扩展名），例如 orders_20261109.sql */
  fileName: string
  /** 文件内容（base64） */
  base64: string
  /** 目标目录或完整文件路径；留空保存到系统下载目录 */
  directory?: string
}

export interface DataExportSaveResult {
  ok: boolean
  path?: string
  bytes?: number
  error?: string
}

export interface DataExportApi {
  /** 把导出内容写进本机磁盘，返回最终路径 */
  save(payload: DataExportSavePayload): Promise<DataExportSaveResult>
  /** 系统下载目录（默认保存位置） */
  downloadsDirectory(): Promise<{ ok: boolean; path?: string; error?: string }>
}
