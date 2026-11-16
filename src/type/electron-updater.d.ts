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
  /** 本机已安装的更高版本程序路径 */
  installedPath?: string
  /** 本机已安装的更高版本 */
  installedVersion?: string
  /** 检查更新失败原因（network=网络异常，server=服务端异常，package=版本记录/安装包不一致） */
  code?: 'network' | 'package' | 'server'
  /** 检查更新失败的说明 */
  error?: string
}

interface ErrorType {
  message: string
  error: Error
}
