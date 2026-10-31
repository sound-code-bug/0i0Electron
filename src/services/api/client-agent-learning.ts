import type { ApiResp } from '@/services/api/client-characters'
import { del, get, post } from '@/utils/request'

export interface AgentLearningSource {
  title?: string
  url: string
}

export interface SaveAgentLearningInput {
  conversation_id: string
  title: string
  summary: string
  details?: string
  category?: 'research' | 'task' | 'knowledge' | 'skill' | 'experience'
  sources?: Array<AgentLearningSource | string>
  tags?: string[]
  importance?: number
  /** 更新已有学习记录；不传则按新内容或指纹新增 */
  memory_id?: number
  /** 本次升级/修正的原因，会写入版本历史 */
  revision_reason?: string
}

export interface AgentLearningRecord {
  id: number
  agent_id: number
  title: string
  summary: string
  details: string
  category: string
  sources: AgentLearningSource[]
  tags: string[]
  importance: number
  task_id: number | null
  revision: number
  revision_reason: string
  revision_history: Array<Record<string, unknown>>
  learned_at: string
  updated_at: string | null
}

export function saveAgentLearning(
  input: SaveAgentLearningInput,
): Promise<ApiResp<{ memory: AgentLearningRecord }>> {
  return post('/client/agent-learning', input)
}

export function listAgentLearning(params?: {
  agent_id?: number
  query?: string
}): Promise<ApiResp<{ items: AgentLearningRecord[]; total: number }>> {
  return get('/client/agent-learning', params, { repeatable: true })
}

export function deleteAgentLearning(
  id: number,
): Promise<ApiResp<boolean>> {
  return del(`/client/agent-learning/${id}`)
}
