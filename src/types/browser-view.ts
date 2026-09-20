/**
 * 浏览器页面查看能力（侧边栏 / 弹出窗口 / Electron webview）的共享类型。
 */

/** 浏览器视图操作结果 */
export interface BrowserViewResult {
  ok: boolean
  error?: { code: string; message: string }
}

/** 侧边栏浏览器状态 */
export interface BrowserSidebarState {
  /** 当前打开的 URL（空字符串表示未打开） */
  url: string
  /** 页面标题 */
  title: string
  /** 是否加载中 */
  isLoading: boolean
  /** 是否可后退 */
  canGoBack: boolean
  /** 是否可前进 */
  canGoForward: boolean
}

/** preload 暴露给渲染进程的浏览器视图 API（弹出窗口模式走主进程 IPC） */
export interface BrowserViewApi {
  /** 打开独立弹出窗口访问 URL */
  openPopup(url: string): Promise<BrowserViewResult>
  /** 关闭独立弹出窗口 */
  closePopup(): Promise<BrowserViewResult>
  /** 在弹出窗口的页面中执行 JS（供 AI 浏览器操作工具使用） */
  evalJs(script: string): Promise<{ ok: boolean; data?: unknown; error?: { code: string; message: string } }>
}
