interface VersionInfo {
  update: boolean
  version: string
  newVersion?: string
  /** 更新说明 */
  update_log?: string
  /** 是否强制更新 */
  is_force?: boolean
  /** 安装包相对/绝对地址 */
  install_url?: string
  /** 安装包文件名 */
  file_name?: string
  /** 安装包大小（字节） */
  file_size?: number
}

interface ErrorType {
  message: string
  error: Error
}
