/** 打开语音通话窗口时传入的角色信息。 */
export interface VoiceCallWindowOptions {
  /** 当前会话 uuid：窗口据此读取角色与头像。 */
  conversationId: string
  /** 角色 id：用于读取开场白，接通时主动开口。 */
  agentId?: number
  /** 角色显示名（主窗口已知时直接传，省一次请求）。 */
  agentName?: string
  /** 角色头像地址，相对路径或完整 URL。 */
  avatarUrl?: string
  /** 角色级虚拟生命开关；聊天和语音通话共享同一份生活状态。 */
  virtualLifeEnabled?: boolean
}

/** 通话窗回传给主窗口的界面状态。 */
export interface VoiceCallWindowState {
  microphoneOn: boolean
  speakerOn: boolean
  /** 通话是否结束（挂断或被用户关闭窗口）。 */
  ended?: boolean
}

export interface VoiceCallEndPayload {
  conversationId: string
  durationSeconds: number
}

export interface VoiceCallWindowApi {
  /** 打开（或聚焦已存在的）独立通话窗口。 */
  open: (options: VoiceCallWindowOptions) => Promise<{ ok: boolean }>
  /** 通话窗自己挂断：关窗并通知主窗口。 */
  hangup: (payload?: VoiceCallEndPayload) => Promise<{ ok: boolean }>
  /** 界面开关变化同步给主窗口。 */
  syncState: (state: VoiceCallWindowState) => Promise<{ ok: boolean }>
  /** 主窗口订阅「通话已结束」，返回取消订阅函数。 */
  onClosed: (callback: (payload?: VoiceCallEndPayload) => void) => () => void
  /** 主窗口订阅通话窗的开关状态。 */
  onState: (
    callback: (state: VoiceCallWindowState) => void,
  ) => () => void
  /** 已开着时切换会话。 */
  onSwitch: (
    callback: (options: VoiceCallWindowOptions) => void,
  ) => () => void
  /** 窗口内的最小化 / 关闭按钮（自绘顶栏用）。 */
  minimize: () => Promise<{ ok: boolean }>
  closeSelf: (payload?: VoiceCallEndPayload) => Promise<{ ok: boolean }>
  /** 查询 / 切换「固定在最顶部」，返回切换后的状态。 */
  getAlwaysOnTop: () => Promise<boolean>
  setAlwaysOnTop: (value: boolean) => Promise<boolean>
}

declare global {
  interface Window {
    voiceCallWindow?: VoiceCallWindowApi
  }
}

export {}
