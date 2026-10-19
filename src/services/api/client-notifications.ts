/**
 * 客户端通知中心 API。
 *
 * 对应后端路由（需要 customerAuth token）：
 * - GET   /client/notifications?limit=50      通知列表（含未读数）
 * - GET   /client/notifications/unread-count  未读通知数
 * - POST  /client/notifications/read/{id}     标记单条已读
 * - POST  /client/notifications/read-all      一键全读
 *
 * 注意：后端统一返回 { status, info, data }（无 code 字段），
 * 请求拦截器的解包逻辑依赖 code 字段 → 此处【不会】解包，
 * 因此返回值类型为完整响应结构，调用方需访问 res.data.xxx。
 */
import { get, post } from '@/utils/request'
import type { NotificationType } from '@/stores/notificationStore'

/** 后端通知列表项 */
export interface ServerNotification {
  id: number
  /** 来源 Agent id（可空） */
  agent_id?: number | null
  /** 角色名称（可空，角色类通知展示用） */
  agent_name?: string | null
  /** 角色头像相对路径（可空，前端经 attachUrl 转可访问地址） */
  agent_icon?: string | null
  /** 关联会话 uuid（可空，点击打开对应聊天记录） */
  conversation_uuid?: string | null
  type: NotificationType
  title: string
  desc: string
  /** 时间戳（ms） */
  time: number
  read: boolean
  route?: string | null
}

/** 通知列表响应 data */
export interface NotificationListData {
  list: ServerNotification[]
  unread_count: number
}

/** 未读数响应 data */
export interface NotificationUnreadData {
  unread_count: number
}

export interface CreateNotificationPayload {
  type: NotificationType
  title: string
  desc: string
  route?: string
  agent_id?: number
  conversation_uuid?: string
}

/** 后端统一响应结构（status/info/data，非 code/message） */
export interface NotificationResponse<T> {
  status: number
  info: string
  data: T
}

/** 获取通知列表（新 → 旧） */
export function getNotifications(limit = 50): Promise<NotificationResponse<NotificationListData>> {
  return get('/client/notifications', { limit })
}

/** 写入一条客户端通知（微信消息、对话完成等本地事件持久化） */
export function createClientNotification(
  payload: CreateNotificationPayload,
): Promise<NotificationResponse<ServerNotification>> {
  return post('/client/notifications', payload)
}

/** 获取未读通知数 */
export function getUnreadCount(): Promise<NotificationResponse<NotificationUnreadData>> {
  return get('/client/notifications/unread-count')
}

/** 标记单条通知已读 */
export function markNotificationRead(id: number | string): Promise<NotificationResponse<null>> {
  return post(`/client/notifications/read/${id}`)
}

/** 一键全读 */
export function markAllNotificationsRead(): Promise<NotificationResponse<{ read_count: number }>> {
  return post('/client/notifications/read-all')
}
