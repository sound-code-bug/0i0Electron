/** 桌面工具单次执行结果（主进程返回，永远可序列化） */
export interface DesktopToolResult {
  ok: boolean
  data?: unknown
  error?: string
}

/** 由 preload 暴露的联网研究工具 API */
export interface WebToolsApi {
  /** 执行单个联网工具（web_search / web_fetch） */
  tool(name: string, args: unknown): Promise<DesktopToolResult>
}

/** 由 preload 暴露的桌面工具 API */
export interface DesktopToolsApi {
  /** 执行单个桌面工具（文件、文档和系统媒体信息等） */
  tool(name: string, args: unknown): Promise<DesktopToolResult>
}

/** 由 preload 暴露的文件工具 API（拖拽/上传时获取本地文件绝对路径） */
export interface FileToolsApi {
  getPathForFile(file: File): string
}

/** 由 preload 暴露的终端工具 API */
export interface TerminalToolsApi {
  /** 执行单个终端工具（terminal_exec） */
  tool(name: string, args: unknown): Promise<DesktopToolResult>
  /** 停止当前正在运行的终端命令 */
  cancel?(): Promise<DesktopToolResult>
}
