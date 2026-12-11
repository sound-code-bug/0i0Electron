/**
 * 桌面控制（Computer Use）共享类型。
 *
 * 主进程负责会话、授权、overlay 和 helper 生命周期；渲染层只通过这些
 * IPC 调用观察/动作，不直接接触 native helper。
 */

export interface DesktopControlResult<T = unknown> {
  ok: boolean
  error?: string
  canceled?: boolean
  data?: T
}

export interface DesktopControlStartOptions {
  duration_minutes?: number
  note?: string
}

export interface DesktopControlSessionInfo {
  active: boolean
  session_id?: string
  started_at?: number
  expires_at?: number
  paused?: boolean
  app?: string
  title?: string
}

export interface DesktopControlObserveOptions {
  include_screenshot?: boolean
  max_elements?: number
  max_depth?: number
  raw_walker?: boolean
}

export interface DesktopControlPeekOptions {
  /** 只用于工具结果和排查，不改变系统状态。 */
  reason?: string
  include_screenshot?: boolean
}

export interface DesktopControlActOptions {
  /** 这一步要做什么，显示在桌面顶部状态条。 */
  intent?: string
  observation_id: string
  action:
    | 'click'
    | 'double_click'
    | 'right_click'
    | 'type'
    | 'key'
    | 'set_value'
    | 'scroll'
    | 'drag'
    | 'focus'
    | 'launch'
  element_id?: string
  x?: number
  y?: number
  to_x?: number
  to_y?: number
  end_x?: number
  end_y?: number
  text?: string
  keys?: string[]
  direction?: 'up' | 'down' | 'left' | 'right'
  amount?: number
  app?: string
  wait_ms?: number
  observe_after?: boolean
  include_screenshot?: boolean
  raw_walker?: boolean
}

export interface DesktopControlWaitOptions {
  condition?: 'delay' | 'window' | 'idle'
  title_contains?: string
  timeout_seconds?: number
}

export interface DesktopControlFocusOptions {
  /** 这一步要做什么，显示在桌面顶部状态条。 */
  intent?: string
  app?: string
  title_contains?: string
  hwnd?: string
  include_screenshot?: boolean
}

export interface DesktopControlApi {
  start(options?: DesktopControlStartOptions): Promise<DesktopControlResult>
  stop(): Promise<DesktopControlResult>
  /** 只读看一眼前台窗口；不需要也不创建桌面控制会话。 */
  peek(options?: DesktopControlPeekOptions): Promise<DesktopControlResult>
  observe(
    options?: DesktopControlObserveOptions,
  ): Promise<DesktopControlResult>
  act(options: DesktopControlActOptions): Promise<DesktopControlResult>
  wait(options?: DesktopControlWaitOptions): Promise<DesktopControlResult>
  windows(): Promise<DesktopControlResult>
  focus(options: DesktopControlFocusOptions): Promise<DesktopControlResult>
  status(): Promise<DesktopControlResult<DesktopControlSessionInfo>>
  pause(): Promise<DesktopControlResult>
  resume(): Promise<DesktopControlResult>
}
