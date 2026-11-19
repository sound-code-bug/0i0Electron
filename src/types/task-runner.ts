/** 通用任务执行：本机脚本 + 服务器脚本 */
export interface LocalScriptRunPayload {
  /** node / php / python / powershell */
  runtime: string
  code: string
  timeout?: number
}

export interface LocalScriptFile {
  name: string
  path: string
  size: number
}

export interface LocalScriptRunResult {
  ok: boolean
  exit_code?: number
  stdout?: string
  stderr?: string
  /** 本轮脚本新建或修改的文件 */
  files?: LocalScriptFile[]
  /** 脚本工作目录：安装目录 file/YYYYMMDD/ */
  output_directory?: string
  error?: string
}

export interface TaskRunnerApi {
  /** 在用户电脑上执行一段脚本（node/php/python/powershell） */
  run(payload: LocalScriptRunPayload): Promise<LocalScriptRunResult>
}
