/**
 * 设置补全具名 API（由 Electron preload 暴露为 window.appSettings；
 * 浏览器环境不存在，需先判空）。主窗与独立设置窗都可调用。
 */

/** 关闭行为：ask 每次询问（弹窗由渲染层 X 按钮触发）/ minimize 隐藏到托盘 / quit 直接退出 */
export type CloseBehavior = 'ask' | 'minimize' | 'quit'

export interface LoginItemState {
  /**
   * 是否支持开机自启。开发态（process.execPath 指向 electron 本体）与
   * 非 Windows/macOS 平台为 false，openAtLogin 恒 false，不要假装已开启；
   * UI 应据此禁用开关并展示 reason。
   */
  supported: boolean
  openAtLogin: boolean
  /** 登录项是否带 --hidden（静默启动到托盘，不弹主窗） */
  startHidden: boolean
  reason?: string
}

export interface SetLoginItemInput {
  openAtLogin: boolean
  /** 仅 openAtLogin=true 时有效；true 时登录项带 --hidden 参数 */
  startHidden?: boolean
}

export type SetLoginItemResult = LoginItemState & {
  ok: boolean
  error?: string
}

export interface AppSettingsApi {
  /** 读取系统登录项真实状态 */
  getLoginItem(): Promise<LoginItemState>
  /** 设置开机自启；返回回读后的系统真实状态 */
  setLoginItem(input: SetLoginItemInput): Promise<SetLoginItemResult>
  /** HTTP 缓存大小（字节，defaultSession.getCacheSize） */
  getCacheSize(): Promise<{ bytes: number; error?: string }>
  /** 在资源管理器打开应用数据目录（固定 userData，不接受任意路径） */
  openUserDataDirectory(): Promise<{ ok: boolean; path: string; error?: string }>
  /**
   * 把主窗隐藏到托盘。托盘不可见时拒绝隐藏并返回 false（防无路可回），
   * UI 应据此提示先开启托盘。
   */
  hideToTray(): Promise<boolean>
  getTrayVisible(): Promise<{ visible: boolean }>
  /**
   * 托盘开关。启动默认开，渲染层启动后推送保存的设置。
   * 防呆：关托盘时若主窗正隐藏，主进程会先显示主窗；
   * 托盘不可见时系统关闭（Alt+F4 等）一律真正退出，不会只隐藏。
   */
  setTrayVisible(visible: boolean): Promise<{ visible: boolean }>
  getCloseBehavior(): Promise<{ closeBehavior: CloseBehavior }>
  /**
   * 同步推送关闭行为（send，无返回值）：启动后与每次改设置时调用，
   * 主进程 close 事件按此处理 quit 真退出 / minimize、ask 隐藏到托盘。
   */
  setCloseBehavior(behavior: CloseBehavior): void
  /**
   * 同步推送「最小化到托盘」（send，无返回值）：启动后与每次改设置时调用，
   * 主进程在主窗 minimize 事件按此隐藏到托盘；托盘不可见时不隐藏，
   * 保持普通最小化到任务栏，避免窗口无处可寻。
   */
  setMinimizeToTray(enabled: boolean): void
  /**
   * 系统关闭（Alt+F4 等）被隐藏到托盘时通知（ask 无法弹窗的兜底提示用）。
   * 返回取消订阅函数。
   */
  onCloseHidden(
    callback: (payload: { closeBehavior: CloseBehavior }) => void,
  ): () => void
  /** 读取保持唤醒 / 全局快捷键真实状态 */
  getAppBehavior(): Promise<AppBehaviorState>
  /** 开关保持唤醒（prevent-display-sleep）；返回回读状态 */
  setKeepAwake(enabled: boolean): Promise<AppBehaviorState & { ok: boolean; error?: string }>
  /**
   * 开关全局快捷键（Ctrl+Shift+O 显示/隐藏主窗口）。
   * 组合已被其它程序占用时 ok=false 并带 error，UI 应回滚开关。
   */
  setGlobalShortcut(enabled: boolean): Promise<AppBehaviorState & { ok: boolean; error?: string }>
}

/** 保持唤醒 / 全局快捷键的真实状态（主进程回读，不拿请求值冒充） */
export interface AppBehaviorState {
  /** powerSaveBlocker 是否正在阻止息屏/休眠 */
  keepAwake: boolean
  /** 全局快捷键是否已注册成功 */
  globalShortcut: boolean
  /** 全局快捷键组合（Electron accelerator 写法） */
  accelerator: string
}
