import { del, get, post, put, resolveApiBaseURL } from '@/utils/request'
import { clientFetch } from './index'
import type { ApiResp } from './client-characters'
import type { ToolResultPayload } from './client-chat'

/** API 基地址：Web 走同源 /Api，Electron 自动使用正式域名。 */
const API_BASE_URL = resolveApiBaseURL()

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
  /** 下一轮默认发言成员，由服务端按轮次给出 */
  next_agent_id?: number | null
  /** 最近一位在群里发言的成员 */
  last_speaker_id?: number | null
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
  /** 本轮实际调用的 LLM 名称 */
  model_name?: string
  content: string
  /** 是否为图片消息（content 为图片地址） */
  is_image?: boolean
  /** 用户自己发的图（私有路径），历史回显用；AI 生成的图走 is_image */
  images?: string[]
  points_consumed?: number
  created_at?: string
  ts?: number
}

/** 我的群聊列表 */
export function getGroups(): Promise<ApiResp<GroupConversation[]>> {
  return get('/client/groups')
}

/** 创建角色群聊（type=1） */
export function createGroup(data: {
  name?: string
  type: number
  agent_ids: number[]
  story_agent_id?: number
}): Promise<ApiResp<GroupConversation>> {
  // 创建失败时不能让弹窗永久停在“创建中”。
  return post('/client/groups', data, { timeout: 20_000 })
}

/** 群聊历史消息（与单聊一致：从新到旧分页，before_id 游标取更早一页） */
export function getGroupMessages(
  uuid: string,
  params?: { limit?: number; before_id?: number },
): Promise<
  ApiResp<{
    group: GroupConversation
    messages: GroupMessage[]
    has_more?: boolean
    next_before_id?: number | null
  }>
> {
  return get(`/client/groups/${uuid}/messages`, {
    limit: params?.limit ?? 20,
    ...(params?.before_id ? { before_id: params.before_id } : {}),
  })
}

/** 静默探测旧链接是否其实是群聊，用于迁移历史的 /dialogue?uuid= 群聊地址。 */
export function detectGroupConversation(
  uuid: string,
): Promise<ApiResp<{ group: GroupConversation; messages: GroupMessage[] }>> {
  return get(`/client/groups/${uuid}/messages`, undefined, {
    repeatable: true,
    skipErrorToast: true,
    skipReport: true,
    timeout: 8_000,
  })
}

/** 群聊主动消息轮询（返回新增消息） */
export function pollGroupMessages(
  uuid: string,
  since?: number,
): Promise<ApiResp<{ messages: GroupMessage[] }>> {
  return get(`/client/groups/${uuid}/poll`, since && since > 0 ? { since } : undefined, {
    repeatable: true,
    skipErrorToast: true,
    skipReport: true,
    timeout: 60_000,
  })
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
  /** 客户端工具执行结果，回到同一成员继续本轮 */
  toolResults?: ToolResultPayload[]
  /** 工具续轮所需的上游思考内容 */
  assistantReasoningContent?: string
  /** 摄像头等工具产生的参考图 */
  images?: string[]
  /** 桌面/摄像头画面：只用于本轮推理，服务端不落盘 */
  privateImages?: string[]
  /** 与单聊一致的本地 Function Calling 定义 */
  tools?: unknown[]
  /** 工具 id 列表：服务端按注册表还原 schema，避免整包内联 */
  toolIds?: number[]
  /** 本地 Skill/插件候选目录：客户端只上报 id、名称和一句话描述 */
  localSkills?: Array<{
    id: string
    name: string
    description: string
    kind: 'skill' | 'plugin'
  }>
  skillAutoMatch?: boolean
  /** 同一用户回合里的工具续轮标记 */
  toolContinuation?: boolean
  /** 思考模式：auto / enabled / disabled */
  thinkingMode?: 'auto' | 'enabled' | 'disabled'
  clientSoul?: string
  clientMemoryContext?: string
  identityContext?: string
  virtualLifeEnabled?: boolean
  fileIds?: number[]
  localFiles?: Array<{
    name: string
    path: string
    size: number
    extension: string
  }>
  clientContext?: Record<string, unknown>
  /** 群聊成员接话轮：message 可为空，由服务端复用最近群聊上下文 */
  groupRelay?: boolean
  /** 各成员选的自建模型（含本机 Key），服务端只取本轮发言人那一份 */
  userModels?: Array<{
    agent_id: number
    model_id: number
    api_keys: string[]
  }>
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
      ...(options?.toolResults?.length
        ? {
            tool_results: options.toolResults.map(
              ({ clientImages: _clientImages, ...tool }) => tool,
            ),
          }
        : {}),
      ...(options?.assistantReasoningContent
        ? {
            assistant_reasoning_content:
              options.assistantReasoningContent,
          }
        : {}),
      ...(options?.images?.length ? { images: options.images } : {}),
      ...(options?.privateImages?.length
        ? { private_images: options.privateImages }
        : {}),
      ...(options?.tools?.length ? { tools: options.tools } : {}),
      ...(options?.toolIds?.length
        ? { tool_ids: options.toolIds }
        : {}),
      ...(options?.localSkills?.length
        ? { local_skills: options.localSkills }
        : {}),
      ...(options?.skillAutoMatch === false ? { skill_auto_match: 0 } : {}),
      ...(options?.toolContinuation ? { tool_continuation: 1 } : {}),
      ...(options?.thinkingMode
        ? { thinking_mode: options.thinkingMode }
        : {}),
      ...(options?.clientSoul
        ? { client_soul: options.clientSoul }
        : {}),
      ...(options?.clientMemoryContext
        ? { client_memory_context: options.clientMemoryContext }
        : {}),
      ...(options?.identityContext
        ? { identity_context: options.identityContext }
        : {}),
      ...(typeof options?.virtualLifeEnabled === 'boolean'
        ? { virtual_life_enabled: options.virtualLifeEnabled }
        : {}),
      ...(options?.fileIds?.length ? { file_ids: options.fileIds } : {}),
      ...(options?.localFiles?.length
        ? { local_files: options.localFiles }
        : {}),
      ...(options?.clientContext
        ? { client_context: options.clientContext }
        : {}),
      ...(options?.groupRelay ? { group_relay: 1 } : {}),
      ...(options?.userModels?.length ? { user_models: options.userModels } : {}),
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
  if (options?.stream === false) {
    const body = (await response.json().catch(() => null)) as
      | ApiResp<Record<string, unknown>>
      | null
    if (!body || body.status !== 200 || !body.data) {
      throw new Error(body?.info || '群聊生成失败')
    }
    const data = body.data
    const frames: string[] = []
    const emit = (event: string, payload: unknown) => {
      frames.push(
        `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`,
      )
    }
    const groupSilent = data.group_silent === true
    emit('start', {
      conversation_id: data.conversation_id,
      speaker_agent_id: data.speaker_agent_id,
      speaker_name: data.speaker_name,
      speaker_icon: data.speaker_icon,
      decision_analysis: data.decision_analysis,
      intent_analysis: data.intent_analysis,
    })
    if (data.reasoning_content && !groupSilent) {
      emit('reasoning', { content: data.reasoning_content })
    }
    const toolCalls = Array.isArray(data.tool_calls)
      ? data.tool_calls
      : []
    for (const call of toolCalls) {
      emit('tool_call', call)
    }
    if (data.awaiting_tools === true || toolCalls.length) {
      emit('awaiting_tools', {
        conversation_id: data.conversation_id,
        tool_calls: toolCalls,
      })
    } else if (
      !groupSilent &&
      typeof data.content === 'string' &&
      data.content.trim()
    ) {
      emit('agent_msg', {
        id: `fallback-${Date.now()}`,
        role: 'assistant',
        speaker_agent_id: data.speaker_agent_id,
        speaker_name: data.speaker_name,
        speaker_icon: data.speaker_icon,
        content: data.content,
        points_consumed: data.points_consumed,
      })
    }
    emit('done', {
      conversation_id: data.conversation_id,
      points_consumed: data.points_consumed,
      remaining_points: data.remaining_points,
      awaiting_tools: data.awaiting_tools === true,
      group_silent: groupSilent,
    })
    const encoded = new TextEncoder().encode(frames.join(''))
    return {
      response,
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoded)
          controller.close()
        },
      }),
    }
  }
  const stream = response.body
  if (!stream) {
    throw new Error('浏览器不支持 ReadableStream')
  }
  return { stream, response }
}

/** 群聊接话决策：上一位成员说完后，下一位是否自然接话 */
export interface GroupRelayDecision {
  next_agent_id: number | null
  next_speaker: {
    agent_id: number
    name: string
    icon: string
    source?: string
    reason?: string
  } | null
}

/** 判断成员之间是否继续自然接话（只做决策，不生成消息） */
export function relayGroupTurn(
  uuid: string,
  afterAgentId: number,
  relayDepth = 0,
  signal?: AbortSignal,
): Promise<ApiResp<GroupRelayDecision>> {
  return post(
    `/client/groups/${uuid}/relay`,
    { after_agent_id: afterAgentId, relay_depth: relayDepth },
    { signal, skipErrorToast: true, skipReport: true },
  )
}

/** 群成员情绪层次（主导 / 夹杂 / 微带） */
export interface GroupMemberEmotionLayer {
  kind: string
  label: string
  intensity: number
  role: string
}

/** 群成员正在做的事 */
export interface GroupMemberActivity {
  label: string
  note?: string
  at?: string
}

/** 群成员与用户的关系 */
export interface GroupMemberRelationship {
  stage: string
  familiarity: number
  trust: number
  affection?: number
  intimacy?: number
  conflict?: number
}

/** 群成员发言意愿（展示层派生指标，不参与发言人轮换） */
export interface GroupMemberWillingness {
  score: number
  level: 'high' | 'medium' | 'low'
  reason: string
}

/** 群成员状态：右侧面板逐成员展示 */
export interface GroupMemberState {
  agent_id: number
  name: string
  icon: string
  mood: string
  valence: number
  arousal: number
  emotion_layers: GroupMemberEmotionLayer[]
  /** awake / busy / asleep 等，来自虚拟生命 */
  availability: string
  activity: GroupMemberActivity | null
  relationship: GroupMemberRelationship
  last_spoke_at: string | null
  last_spoke_ts: number | null
  is_next_speaker: boolean
  is_last_speaker?: boolean
  speak_willingness: GroupMemberWillingness
  /** virtual_life=虚拟生命（含情绪层次） persona=人格状态兜底 */
  source: 'virtual_life' | 'persona'
}

export interface GroupMemberStatesPayload {
  uuid: string
  name: string
  next_agent_id: number | null
  last_speaker_id?: number | null
  members: GroupMemberState[]
  updated_at: string
}

/** 群成员状态（只读）：右侧面板数据源 */
export async function getGroupMemberStates(uuid: string) {
  return get<ApiResp<GroupMemberStatesPayload>>(
    `/client/groups/${uuid}/members/state`,
  )
}
