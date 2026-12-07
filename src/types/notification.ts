/** 消息通知载荷（渲染进程 → 主进程原生通知） */
export interface NotifyPayload {
  id?: string
  title: string
  body: string
  /** 消息来源：剧情推送 / 系统通知 等 */
  source?: string
  /** 自定义图标（public 目录下的相对路径，缺省用应用图标） */
  icon?: string
  /** 点击弹窗后跳转的路由，如 /dialogue */
  route?: string
  /** 关联会话 uuid（点击跳转 /dialogue 并打开对应聊天记录） */
  conversationId?: string
  /** 来源 Agent id（点击跳转对应角色会话） */
  agentId?: number
  /** 等待用户处理的交互请求 ID，处理完成后用于关闭提示 */
  interactionId?: string
  /** 是否静音（false 时播放系统提示音，与设置联动） */
  silent?: boolean
  /** Windows 弹窗停留时长：default 由系统决定 / never 持续显示 */
  timeoutType?: 'default' | 'never'
}

/** 通知发送结果 */
export interface NotifyResult {
  ok: boolean
  /** skipped：总开关关闭被拦截；unsupported：系统不支持；error：发送失败；fallback：应用内兜底展示 */
  code?: 'skipped' | 'unsupported' | 'error' | 'fallback'
  /** 是否被合并为聚合通知（多消息堆叠） */
  stacked?: boolean
  message?: string
}

/** 解析后的消息（含来源信息） */
export interface IncomingMessage {
  title: string
  body: string
  source: string
  route?: string
  conversationId?: string
  agentId?: number
  interactionId?: string
  /** 通知图标（角色照片，原生通知需 dataURL） */
  icon?: string
  /** 消息本身的产生时间（ms）。缺省时用到达时间，避免旧消息被当成刚发生。 */
  time?: number
}
