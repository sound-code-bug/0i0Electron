/**
 * 客户端设置与记忆 API。
 *
 * 对应后端路由（需要 customerAuth token）：
 * - GET    /client/settings           获取用户设置
 * - PUT    /client/settings           更新用户设置（局部合并）
 * - POST   /client/settings/export    导出设置数据
 * - GET    /client/memory             获取记忆列表
 * - POST   /client/memory             创建记忆项
 * - PUT    /client/memory/:id         更新记忆项
 * - DELETE /client/memory/:id         删除记忆项
 * - DELETE /client/memory/all         清空全部记忆
 *
 * 后端统一响应结构为 { status, info, data }（status=200 表示成功），
 * 与 client-auth.ts 的 AuthResult 约定一致（该接口组未走 { code, data } 标准拦截器解包）。
 */
import { get, put, post, del } from '@/utils/request'
import type { AppSettings } from '@/components/settings/useSettings'

/** 后端统一响应包装（status=200 成功） */
export interface ClientApiResult<T = unknown> {
  status: number
  info: string
  data: T
}

export interface MemoryItem {
  id: string
  title: string
  content: string
  category: 'preference' | 'history' | 'summary' | 'custom'
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface MemoryListResponse {
  items: MemoryItem[]
  total: number
}

/**
 * 角色长期记忆（后端 agent_memories）。
 *
 * 与 MemoryItem 的区别：这不是用户手动维护的片段，而是每轮对话结束后
 * 由 AI 自动提炼、按「用户 + 角色」分别保存的记忆，会真正注入后续对话。
 */
export interface AgentMemoryItem {
  id: string
  agentId: number
  agentName: string
  category: string
  content: string
  importance: number
  memoryKey?: string
  metadata?: Record<string, unknown> | null
  lastUsedAt: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface AgentMemoryListResponse {
  items: AgentMemoryItem[]
  total: number
}

export interface SettingsExportData {
  settings: Partial<AppSettings>
  memory: MemoryItem[]
  exportedAt: string
  version: string
}

export interface FeedbackResult {
  id: string
  createdAt: string | null
}

const requestConfig = { unwrapResponse: false } as const

/** 获取用户设置 */
export function getSettings(): Promise<ClientApiResult<Partial<AppSettings>>> {
  return get('/client/settings', undefined, requestConfig)
}

/** 更新用户设置（局部合并） */
export function updateSettings(params: Partial<AppSettings>): Promise<ClientApiResult<Partial<AppSettings>>> {
  return put('/client/settings', params, requestConfig)
}

/** 获取用户记忆列表 */
export function getMemories(params?: {
  page?: number
  pageSize?: number
  category?: string
}): Promise<ClientApiResult<MemoryListResponse>> {
  return get('/client/memory', params, requestConfig)
}

/** 创建记忆项 */
export function createMemory(
  params: Omit<MemoryItem, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<ClientApiResult<MemoryItem>> {
  return post('/client/memory', params, requestConfig)
}

/** 更新记忆项 */
export function updateMemory(
  id: string,
  params: Partial<Omit<MemoryItem, 'id' | 'createdAt' | 'updatedAt'>>,
): Promise<ClientApiResult<MemoryItem>> {
  return put(`/client/memory/${id}`, params, requestConfig)
}

/** 删除单个记忆项 */
export function deleteMemory(id: string): Promise<ClientApiResult<null>> {
  return del(`/client/memory/${id}`, requestConfig)
}

/** 清空全部记忆 */
export function clearAllMemories(): Promise<ClientApiResult<null>> {
  return del('/client/memory/all', requestConfig)
}

/** 获取角色长期记忆列表（可按角色过滤） */
export function getAgentMemories(params?: {
  agentId?: number
  page?: number
  pageSize?: number
}): Promise<ClientApiResult<AgentMemoryListResponse>> {
  return get('/client/agent-memories', params, requestConfig)
}

/** 删除单条角色长期记忆 */
export function deleteAgentMemory(id: string): Promise<ClientApiResult<null>> {
  return del(`/client/agent-memories/${id}`, requestConfig)
}

/** 清空角色长期记忆（传 agentId 时只清该角色） */
export function clearAgentMemories(agentId?: number): Promise<ClientApiResult<null>> {
  return del('/client/agent-memories', {
    ...requestConfig,
    params: agentId ? { agentId } : undefined,
  })
}

/** 导出设置与记忆数据 */
export function exportSettingsAndMemory(): Promise<ClientApiResult<SettingsExportData>> {
  return post('/client/settings/export', {}, requestConfig)
}

/** 提交意见反馈 */
export function submitFeedback(params: {
  category: string
  content: string
}): Promise<ClientApiResult<FeedbackResult>> {
  return post('/client/feedback', params, requestConfig)
}

/** 删除全部对话历史 */
export function deleteAllConversations(): Promise<ClientApiResult<null>> {
  return del('/client/conversations', requestConfig)
}
