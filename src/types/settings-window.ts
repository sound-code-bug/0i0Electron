export interface SettingsWindowApi {
  /** 打开（或聚焦已存在的）独立设置窗口，并定位到指定面板。 */
  open: (
    key?: string,
    themeMode?: 'light' | 'dark' | 'system',
  ) => Promise<{ ok: boolean }>
  /** 关闭设置窗口（渲染层自绘顶栏的关闭按钮用）。 */
  close: () => Promise<{ ok: boolean }>
  /** 通知主进程把本次设置变更广播给其它窗口。 */
  broadcastChange: (payload: unknown) => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    settingsWindow?: SettingsWindowApi
  }
}

export {}
