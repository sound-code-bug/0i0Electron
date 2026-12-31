/**
 * 客户端自定义模型接口。
 *
 * 对应后端路由（需要 chat.auth token）：
 * - GET    /client/models/available                       可选模型清单（平台 + 自建）
 * - GET    /client/models/providers                       我的供应商（含模型，无 Key）
 * - POST   /client/models/providers                       新建供应商（可带首个模型）
 * - PUT    /client/models/providers/:id                   改供应商
 * - DELETE /client/models/providers/:id                   删供应商（级联删模型）
 * - POST   /client/models/providers/:id/models            加模型
 * - PUT    /client/models/:id                             改模型
 * - DELETE /client/models/:id                             删模型
 * - POST   /client/models/providers/:id/check             上报本机探测结果
 * - PUT    /client/models/default                         用户级默认模型
 * - PUT    /client/agents/:agentId/model                  角色级默认模型
 * - GET    /client/conversations/:uuid/members            群聊成员 + 各自模型
 * - PUT    /client/conversations/:uuid/members/:agentId/model  给成员设模型
 *
 * 桌面端 Key 只存在本机（window.modelKeys），不随这些接口发送。
 * 注意：供应商下的模型后端按 id 返回、没有排序字段，也不回读用户级默认；
 * 星标调序靠 modelStore 本机记录在同步后排回第一，并调 PUT /client/models/default。
 */
import { get, put, post, del } from '@/utils/request'
import type { ClientApiResult } from './client-settings'

const requestConfig = { unwrapResponse: false } as const

export type ModelApiFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'

export type ModelSelectionPayload =
  | { kind: 'user'; id: number }
  | { kind: 'platform'; id: number }
  | { kind: 'default' }

export interface ApiUserModel {
  id: number
  provider_id: number
  model_identifier: string
  display_name: string
  label: string
  series: string
  context_input: number | null
  context_output: number | null
  tool_rounds: number
  vision: boolean
  thinking_param: string
  thinking_values: string[]
  temperature: number | null
  top_p: number | null
  top_k: number | null
  status: number
}

export interface ApiProvider {
  id: number
  name: string
  preset_id: string
  format: ModelApiFormat
  base_url: string
  full_url: boolean
  headers: Array<{ name: string; value: string }>
  compat: Record<string, boolean>
  status: number
  last_checked_at: string | null
  last_check_status: number | null
  key_set_at: string | null
  models: ApiUserModel[]
}

export interface ApiAvailableModel {
  kind: 'platform' | 'user'
  id: number
  model_identifier: string
  label: string
  provider: string
  provider_id?: number
  /** 平台模型：是否为全局默认 */
  is_default?: boolean
  billable: boolean
  /** 平台模型图标地址；没配时服务端回落到供应商图标 */
  icon?: string
  /** 每 1M tokens 的积分（平台模型才有），客户端用来标价 */
  input_price?: number
  output_price?: number
  vision?: boolean
  tools?: boolean
  has_key_hint?: boolean
}

export interface ApiConversationMember {
  agent_id: number
  name: string
  icon: string
  model: {
    kind: 'platform' | 'user'
    id: number
    label: string
    source: 'conversation' | 'agent' | 'platform'
    billable: boolean
    needs_key?: boolean
  }
}

export function fetchAvailableModels(): Promise<
  ClientApiResult<{ platform: ApiAvailableModel[]; own: ApiAvailableModel[] }>
> {
  return get('/client/models/available', undefined, requestConfig)
}

export function fetchProviders(): Promise<ClientApiResult<ApiProvider[]>> {
  return get('/client/models/providers', undefined, requestConfig)
}

export function createProvider(payload: {
  name: string
  preset_id?: string
  format?: ModelApiFormat
  base_url: string
  full_url?: boolean
  headers?: Array<{ name: string; value: string }>
  compat?: Record<string, boolean>
  models?: Array<{ model_identifier: string; display_name?: string }>
}): Promise<ClientApiResult<ApiProvider>> {
  return post('/client/models/providers', payload, requestConfig)
}

export function updateProvider(
  id: number,
  payload: {
    name?: string
    format?: ModelApiFormat
    base_url?: string
    full_url?: boolean
    headers?: Array<{ name: string; value: string }>
    compat?: Record<string, boolean>
    status?: number
  },
): Promise<ClientApiResult<ApiProvider>> {
  return put(`/client/models/providers/${id}`, payload, requestConfig)
}

export function deleteProvider(id: number): Promise<ClientApiResult<null>> {
  return del(`/client/models/providers/${id}`, requestConfig)
}

export function createModel(
  providerId: number,
  payload: Partial<Omit<ApiUserModel, 'id' | 'provider_id' | 'label' | 'status'>> & {
    model_identifier: string
  },
): Promise<ClientApiResult<ApiUserModel>> {
  return post(`/client/models/providers/${providerId}/models`, payload, requestConfig)
}

export function updateModel(
  id: number,
  payload: Partial<Omit<ApiUserModel, 'id' | 'provider_id' | 'label' | 'status'>>,
): Promise<ClientApiResult<ApiUserModel>> {
  return put(`/client/models/${id}`, payload, requestConfig)
}

export function deleteModel(id: number): Promise<ClientApiResult<null>> {
  return del(`/client/models/${id}`, requestConfig)
}

export function reportProviderCheck(
  id: number,
  payload: { http_status?: number; ok?: boolean },
): Promise<ClientApiResult<null>> {
  return post(`/client/models/providers/${id}/check`, payload, requestConfig)
}

export function setDefaultUserModel(id: number | null): Promise<ClientApiResult<null>> {
  return put('/client/models/default', { id: id ?? 0 }, requestConfig)
}

export function fetchConversationMembers(
  uuid: string,
): Promise<ClientApiResult<ApiConversationMember[]>> {
  return get(`/client/conversations/${uuid}/members`, undefined, requestConfig)
}

export function setConversationMemberModel(
  uuid: string,
  agentId: number,
  payload: ModelSelectionPayload,
): Promise<ClientApiResult<{ from: string; to: string }>> {
  return put(`/client/conversations/${uuid}/members/${agentId}/model`, payload, requestConfig)
}

export function setAgentDefaultModel(
  agentId: number,
  payload: ModelSelectionPayload,
): Promise<ClientApiResult<null>> {
  return put(`/client/agents/${agentId}/model`, payload, requestConfig)
}
