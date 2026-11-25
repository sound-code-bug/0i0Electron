/** 菜单栏「编辑」分类可触发的原生编辑动作（转发到 webContents，替代已废弃的 execCommand） */
export type EditAction = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll'

/** 菜单栏「视图」分类可触发的原生视图动作 */
export type ViewAction =
  | 'reload'
  | 'forceReload'
  | 'toggleDevTools'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'toggleFullScreen'

/** 菜单栏右侧窗口控制按钮动作 */
export type WindowControl = 'minimize' | 'maximize' | 'restore' | 'close'

/** 由 preload 暴露的窗口动作 API */
export interface WindowActionsApi {
  /** 执行原生编辑动作，返回是否成功派发 */
  edit(action: EditAction): Promise<boolean>
  /** 执行原生视图动作，返回是否成功派发 */
  view(action: ViewAction): Promise<boolean>
  /** 窗口控制：最小化 / 最大化切换 / 关闭 */
  control(action: WindowControl): Promise<boolean>
  /** 真正退出应用（关闭确认弹窗的「直接退出」） */
  quit(): Promise<boolean>
}
