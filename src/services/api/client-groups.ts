import { del, get, post, put } from '@/utils/request'
import { clientFetch } from './index'
import type { ApiResp } from './client-characters'

/** API 基地址：dev 走 Vite 代理（/Api），本地开发为完整地址（VITE_API_BASE_URL，如 http://localhost:8091/Api） */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '/Api'

/** 群成员 */
export interface GroupMember {
  agent_id: number
  name: string
  icon: string
}

/** 群聊会话 */
export interface GroupConversation {
  uuid: string
  name: string
  /** 1=角色群聊 2=剧情群聊 */
  type: number
  story_agent_id?: number | null
  story_name?: string | null
  story_icon?: string | null
  /** 主动消息开关 0=关 1=开 */
  proactive_enabled?: number
  members: GroupMember[]
  last_message?: string
  last_message_at?: string
  created_at?: string
}

/** 群聊消息 */
export interface GroupMessage {
  id: number
  role: 'user' | 'assistant' | 'narrator' | 'invite'
  speaker_agent_id: number | null
  speaker_name: string
  speaker_icon: string
  content: string
  /** 是否为图片消息（content 为图片地址） */
  is_image?: boolean
  points_consumed?: number
  created_at?: string
  ts?: number
}

/** 我的群聊列表 */
export function getGroups(): Promise<ApiResp<GroupConversation[]>> {
  return get('/client/groups')
}

/** 创建群聊（角色群聊 type=1 / 剧情群聊 type=2） */
export function createGroup(data: {
  name?: string
  type: number
  agent_ids: number[]
  story_agent_id?: number
}): Promise<ApiResp<GroupConversation>> {
  return post('/client/groups', data)
}

/** 群聊历史消息 */
export function getGroupMessages(
  uuid: string,
): Promise<ApiResp<{ group: GroupConversation; messages: GroupMessage[] }>> {
  return get(`/client/groups/${uuid}/messages`)
}

/** 群聊主动消息轮询（返回新增消息） */
export function pollGroupMessages(
  uuid: string,
): Promise<ApiResp<{ messages: GroupMessage[] }>> {
  return get(`/client/groups/${uuid}/poll`, undefined, { repeatable: true })
}

/** 群聊图片结果落库 */
export function storeGroupImage(
  uuid: string,
  data: { image_url: string; speaker_agent_id: number },
): Promise<ApiResp<{ id: number }>> {
  return post(`/client/groups/${uuid}/image`, data)
}

/** 修改群名 */
export function renameGroup(uuid: string, name: string): Promise<ApiResp<GroupConversation>> {
  return put(`/client/groups/${uuid}`, { name })
}

/** 群聊主动消息开关 */
export function toggleGroupProactive(
  uuid: string,
  enabled: boolean,
): Promise<ApiResp<{ proactive_enabled: number }>> {
  return put(`/client/groups/${uuid}/proactive`, { enabled })
}

/** 删除群聊 */
export function deleteGroup(uuid: string): Promise<ApiResp<null>> {
  return del(`/client/groups/${uuid}`)
}

/** 群聊发言（SSE） */
export interface GroupChatOptions {
  /** 流式对话 */
  stream?: boolean
  /** 分段回复（按换行拆分为多个气泡） */
  splitReply?: boolean
}

export async function streamGroupChat(
  uuid: string,
  message: string,
  atAgentId?: number,
  skillIds: number[] = [],
  signal?: AbortSignal,
  options?: GroupChatOptions,
): Promise<{ stream: ReadableStream<Uint8Array>; response: Response }> {
  const response = await clientFetch(`${API_BASE_URL}/client/groups/${uuid}/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message,
      ...(atAgentId ? { at_agent_id: atAgentId } : {}),
      ...(skillIds.length ? { skill_ids: skillIds } : {}),
      stream: options?.stream === false ? 0 : 1,
      split_reply: options?.splitReply === false ? 0 : 1,
    }),
    signal,
  })
  if (!response.ok) {
    // 401 未登录统一固定友好文案
    if (response.status === 401) {
      throw new Error('您的账号未登录 暂不支持此功能，登录后重试')
    }
    const body = await response.json().catch(() => null)
    throw new Error(body?.info || `群聊发言失败（${response.status}）`)
  }
  const stream = response.body
  if (!stream) {
    throw new Error('浏览器不支持 ReadableStream')
  }
  return { stream, response }
}
