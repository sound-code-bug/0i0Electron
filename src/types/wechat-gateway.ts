/**
 * 微信 ClawBot 网关（iLink 协议）共享类型。
 *
 * 底层协议：微信官方 ClawBot 插件 iLink API（ilinkai.weixin.qq.com），
 * 纯 HTTP/JSON，无需 SDK，Electron 主进程直接 fetch 调用。
 */

/** 绑定状态 */
export type WechatBindStatus =
  | 'unbound'          // 未绑定
  | 'pending'          // 等待扫码
  | 'scanned'          // 已扫码，等待确认
  | 'confirmed'        // 绑定成功
  | 'expired'          // 二维码过期
  | 'error'            // 绑定过程异常

/** 绑定会话信息（持久化到 settings-storage） */
export interface WechatBindSession {
  /** 绑定状态 */
  status: WechatBindStatus
  /** iLink bot_token（扫码确认后签发，后续所有请求 Bearer 鉴权） */
  botToken: string | null
  /** 微信用户昵称 */
  nickname: string | null
  /** 微信用户头像 URL */
  avatar: string | null
  /** 绑定时间戳（ISO 8601） */
  boundAt: string | null
  /** 当前二维码内容（iLink 的 qrcode_img_content URL，pending 状态时用于 sidebar 展示） */
  qrDataUrl: string | null
  /** 二维码 hash 标识符（iLink 的 qrcode 字段，用于 get_qrcode_status 轮询） */
  qrToken: string | null
  /** 二维码过期时间戳（ms） */
  qrExpiresAt: number | null
  /** 消息由服务器常驻进程消费，桌面端不得再次长轮询 */
  serverManaged?: boolean
}

/** 微信联系人 ↔ 会话 uuid 映射 */
export interface WechatConversationMap {
  [wechatUserId: string]: string  // 微信联系人 ID → 对话 uuid
}

/** iLink getupdates 返回的原始消息条目（协议字段，主进程负责归一化） */
export interface WechatRawItem {
  /** 1=文本 2=图片 3=语音 4=文件 5=视频 */
  type?: number
  text_item?: { text?: string }
  image_item?: Record<string, unknown>
  file_item?: Record<string, unknown>
  voice_item?: Record<string, unknown>
  video_item?: Record<string, unknown>
}

/** iLink getupdates 返回的原始消息（协议字段） */
export interface RawWechatMessage {
  seq?: number
  message_id?: number | string
  from_user_id?: string
  to_user_id?: string
  client_id?: string
  /** 1=用户消息 2=机器人消息 */
  message_type?: number
  message_state?: number
  /** 回复当前消息时必须原样回传的会话上下文 token */
  context_token?: string
  create_time_ms?: number
  item_list?: WechatRawItem[]
}

/** iLink 收到的一条微信消息（主进程归一化后广播给渲染进程） */
export interface WechatMessage {
  /** 稳定消息 ID（优先取 message_id，缺失时用 seq + from + token 拼接） */
  id: string
  message_id?: number | string
  seq?: number
  /** 发送者微信 ID（协议字段 from_user_id） */
  from: string
  from_user_id: string
  from_name: string
  to_user_id?: string
  /** 回复时必须回传给 sendmessage 的会话 token */
  context_token: string
  /** 文本内容（从 item_list 提取） */
  text: string
  /** 消息时间戳（Unix ms） */
  ts: number
  /** 消息类型：text / image / file / video / audio */
  type: 'text' | 'image' | 'file' | 'video' | 'audio'
  /** 附件 URL（非文本消息时） */
  file_url?: string
}

/** 网关状态 */
export interface WechatGatewayStatus {
  bound: boolean
  nickname: string | null
  avatar: string | null
  polling: boolean
  serverManaged: boolean
  error: string | null
}

/** 网关近期收到过消息的微信会话（群/联系人） */
export interface WechatChatInfo {
  id: string
  /** 目前只有微信 ID；群名未在 iLink 协议里返回时为 ID */
  name: string
  lastText: string
  lastTs: number
  contextToken: string
}

/** preload 暴露给渲染进程的 window.wechatGateway API */
export interface WechatGatewayApi {
  /** 获取当前绑定状态 */
  getStatus(): Promise<WechatGatewayStatus>

  /** 开始绑定：获取 iLink 二维码，进入 pending 状态 */
  startBind(): Promise<{ success: boolean; qrDataUrl?: string; error?: string }>

  /** 轮询扫码状态：返回当前 WechatBindStatus */
  pollBindStatus(): Promise<WechatBindStatus>

  /** 取消绑定（中止当前绑定流程） */
  cancelBind(): Promise<void>

  /** 解绑：清除 bot_token 与所有会话映射 */
  unbind(): Promise<void>

  /** 开始长轮询收消息（绑定成功后调用，主进程后台常驻） */
  startPolling(): Promise<void>

  /** 停止长轮询 */
  stopPolling(): Promise<void>

  /** 切换消息消费方；服务端接管后会立即停止桌面端长轮询 */
  setServerManaged(enabled: boolean): Promise<void>

  /** 向微信联系人发消息（contextToken 为入站消息的会话 token，回复时必须回传） */
  sendMessage(
    to: string,
    text: string,
    contextToken?: string,
  ): Promise<{ success: boolean; error?: string }>

  /** 列出近期收到过消息的微信会话，用于按 ID/内容定位收件人 */
  listChats(): Promise<WechatChatInfo[]>

  /**
   * 获取绑定凭据状态（绑定成功后调用）。
   * 明文 bot_token 不再下发渲染层，只返回绑定状态与掩码。
   */
  getBindCredentials(): Promise<{
    connected: true
    maskedToken: string
    nickname: string | null
    avatar: string | null
  } | null>

  /**
   * 平台账号关联：由主进程代理请求后端，bot_token 只在主进程内使用。
   * 渲染层只提供接口基址与自身登录 token。
   */
  bindPlatformAccount(params: {
    apiBase: string
    authToken: string
  }): Promise<{
    success: boolean
    status?: number
    info?: string
    data?: { gateway_mode?: 'local' | 'server'; [key: string]: unknown }
    error?: string
  }>

  /** 订阅微信消息事件（渲染进程监听） */
  onMessage(callback: (msg: WechatMessage) => void): () => void

  /** 订阅绑定状态变更事件 */
  onStatusChange(callback: (status: WechatGatewayStatus) => void): () => void
}
