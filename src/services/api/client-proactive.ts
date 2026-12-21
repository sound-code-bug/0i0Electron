/**
 * 客户端主动消息 API（轮询 / 确认 / 开关）。
 *
 * 对应后端路由（需要 customerAuth token），参数名以 haokaApi
 * ClientProactiveController 为准（conversation_id 为会话 uuid）：
 * - GET  /client/proactive/status?conversation_id=xxx   主动消息状态
 * - PUT  /client/proactive/toggle-master                总开关（全局）
 * - PUT  /client/proactive/toggle-current               当前对话开关
 * - GET  /client/proactive/poll?conversation_id=xxx     轮询主动消息
 * - POST /client/proactive/ack/{id}                     确认单条
 * - POST /client/proactive/ack-batch                    批量确认某对话未读
 * - GET  /client/proactive/unread-summary               未读汇总
 *
 * 注意：后端统一返回 { status, info, data }（无 code 字段），
 * 请求拦截器的解包逻辑依赖 code 字段 → 此处【不会】解包，
 * 因此返回值类型为完整响应结构，调用方需访问 res.data.xxx。
 */
import { get, put, post } from '@/utils/request'

/** 后端统一响应结构（status/info/data，非 code/message） */
export interface ProactiveResponse<T> {
  status: number
  info: string
  data: T
}

/** 主动消息状态（status / toggle 的 data） */
export interface ProactiveStatus {
  /** 总开关（用户级） */
  proactive_enabled: boolean | number
  /** 服务端是否启用心跳主动消息 */
  heartbeat_enabled?: boolean
  /** 当前对话是否开启（总开关 && 对话开关） */
  current_enabled: boolean
  /** 下一次心跳检查时间 */
  next_heartbeat_at?: string | null
  /** 当前对话的 agent id */
  current_agent_id: number | null
}

/** 轮询返回的主动消息 */
export interface ProactivePollMessage {
  id: number
  /** 与历史接口相同的聊天消息 ID，用于实时追加后保持去重。 */
  chat_message_id?: number | null
  content: string
  /** 生成这条主动消息实际消耗的积分 */
  points_consumed?: number
  /** 扣费后的可用积分 */
  remaining_points?: number
  trigger_type: string
  /** 发送这条主动消息时角色的心情 */
  mood?: string
  agent_id: number
  conversation_uuid?: string
  /** 角色姓名（通知标题展示） */
  agent_name?: string
  /** 角色照片 URL（通知图标，前端转 dataURL） */
  agent_icon?: string
  /** 剧情名称（剧情类 agent 或群聊剧情；无则 null） */
  story_name?: string | null
  /** 这条消息本身的落库时间（ms）。通知中心按它算时间，别用轮询到的时间。 */
  time?: number | null
}

/** 轮询结果（poll 的 data；无消息时 message 为 null） */
export interface ProactivePollResult {
  message?: ProactivePollMessage | null
}

/** 未读汇总（unread-summary 的 data） */
export interface UnreadSummary {
  total_unread: number
}

export interface ProactiveSendResult {
  message_id: number
  conversation_uuid: string
  content: string
  mood?: string
  next_heartbeat_at?: string | null
  created_at: string
}

/** 获取主动消息状态（可指定对话查询 current_enabled） */
export function getProactiveStatus(
  conversationId?: string,
): Promise<ProactiveResponse<ProactiveStatus>> {
  return get('/client/proactive/status', conversationId ? { conversation_id: conversationId } : undefined)
}

/** 切换总开关（全局） */
export function toggleMaster(
  enabled: boolean,
): Promise<ProactiveResponse<{ proactive_enabled: boolean | number }>> {
  return put('/client/proactive/toggle-master', { enabled })
}

/** 切换当前对话的主动消息开关 */
export function toggleCurrent(
  conversationId: string,
  enabled?: boolean,
): Promise<
  ProactiveResponse<{
    current_enabled: boolean
    heartbeat_enabled?: boolean
    next_heartbeat_at?: string | null
  }>
> {
  return put('/client/proactive/toggle-current', {
    conversation_id: conversationId,
    ...(enabled !== undefined ? { enabled } : {}),
  })
}

/** 轮询主动消息（不传对话则全局泵；传对话则优先该对话） */
export function pollProactive(conversationId?: string, beforeId?: number): Promise<ProactiveResponse<ProactivePollResult>> {
  return get(
    '/client/proactive/poll',
    { conversation_id: conversationId, before_id: beforeId },
    {
      repeatable: true,
      skipErrorToast: true,
      skipReport: true,
      timeout: 60_000,
    },
  )
}

/** 确认单条主动消息 */
export function ackProactive(id: number): Promise<ProactiveResponse<null>> {
  return post(`/client/proactive/ack/${id}`)
}

/** ack-batch 返回：微信式已读后的最后已读消息 ID */
export interface AckBatchResult {
  /** 同时确认的主动消息条数（兼容保留） */
  acked_count: number
  /** 更新后的最后已读消息 ID（0 = 会话暂无消息） */
  last_read_message_id: number
  /** 会话类型：1=单聊 2=群聊 */
  conv_type?: number
}

/** 批量确认某对话的所有未读消息（微信式已读，静默，不弹提示） */
export function ackBatchProactive(conversationId: string): Promise<ProactiveResponse<AckBatchResult>> {
  return post(
    '/client/proactive/ack-batch',
    { conversation_id: conversationId },
    { skipErrorToast: true, skipReport: true, timeout: 60_000 },
  )
}

/** 未读汇总 */
export function getUnreadSummary(): Promise<ProactiveResponse<UnreadSummary>> {
  return get('/client/proactive/unread-summary')
}

/** 在当前对话中立即写入一条主动助手消息 */
export function sendProactiveMessage(
  conversationId: string,
  content: string,
): Promise<ProactiveResponse<ProactiveSendResult>> {
  return post('/client/proactive/send', {
    conversation_id: conversationId,
    content,
  })
}

/** 写入一条当前任务的阶段进度，不产生主动消息未读或系统通知。 */
export function sendProgressMessage(
  conversationId: string,
  content: string,
): Promise<ProactiveResponse<ProactiveSendResult>> {
  return post('/client/progress/send', {
    conversation_id: conversationId,
    content,
  })
}
