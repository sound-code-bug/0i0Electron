/** 数据库导出：由 preload 暴露的本地保存能力 */
export interface DataExportSavePayload {
  /** 文件名（带扩展名），例如 orders_20261109.sql */
  fileName: string
  /** 文件内容（base64）；图片落盘时可以不传，改用 url 让主进程抓取 */
  base64?: string
  /** 图片直链：base64 为空时由主进程 net.fetch 下载，避免渲染层 CORS 限制 */
  url?: string
  /** 兼容字段；模型创建文件时不会被当作落盘目录使用 */
  directory?: string
  /**
   * created：模型创建/导出的文件，写入安装目录 file/YYYYMMDD/；
   * images：模型生成的图片，写入安装目录 images/YYYYMMDD/；
   * downloads：用户主动下载的文件，写入系统下载目录。默认 created。
   */
  destination?: 'created' | 'images' | 'downloads'
}

export interface DataExportSaveResult {
  ok: boolean
  path?: string
  /** 实际写入的目录（images/created 时是当天的日期目录） */
  dir?: string
  bytes?: number
  error?: string
}

export interface DataExportApi {
  /** 把导出内容写进本机磁盘，返回最终路径 */
  save(payload: DataExportSavePayload): Promise<DataExportSaveResult>
  /** 系统下载目录（仅用于用户主动下载） */
  downloadsDirectory(): Promise<{ ok: boolean; path?: string; error?: string }>
}
