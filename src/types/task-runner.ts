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
  /** 脚本产物，已复制到下载目录 */
  files?: LocalScriptFile[]
  error?: string
}

export interface TaskRunnerApi {
  /** 在用户电脑上执行一段脚本（node/php/python/powershell） */
  run(payload: LocalScriptRunPayload): Promise<LocalScriptRunResult>
}
