import type { ApiResp } from '@/services/api/client-characters'
import { get, patch, post } from '@/utils/request'

export type ComputerTaskStatus =
  | 'running'
  | 'paused'
  | 'done'
  | 'failed'
  | 'cancelled'

export interface ComputerTask {
  id: number
  agent_id: number | null
  conversation_id: number | null
  goal: string
  status: ComputerTaskStatus
  current_step: number
  max_steps: number
  summary: string | null
  error: string | null
  started_at: string | null
  finished_at: string | null
  actions_count: number
  created_at: string | null
}

export interface ComputerAction {
  id: number
  task_id: number
  step: number
  action: string
  arguments: Record<string, unknown> | null
  status: string
  result_summary: string | null
  screenshot_path: string | null
  created_at: string | null
}

export interface ComputerTaskDetail extends ComputerTask {
  actions: ComputerAction[]
  screenshots: Array<{
    id: number
    step: number
    path: string
    width: number | null
    height: number | null
  }>
}

export interface ComputerNextStep {
  done: boolean
  action: string
  arguments: Record<string, unknown>
  reason: string
  expect: string
  model: string
}

export function nextComputerStep(input: {
  goal: string
  screenshot: string
  history?: Array<Record<string, unknown>>
  model_id?: number
  text_context?: string
}): Promise<ApiResp<ComputerNextStep>> {
  return post('/client/computer/next-step', input)
}

export function getComputerTasks(): Promise<ApiResp<{ data: ComputerTask[] }>> {
  return get('/client/computer/tasks')
}

export function createComputerTask(input: {
  goal: string
  agent_id?: number
  conversation_id?: number
  max_steps?: number
  metadata?: Record<string, unknown>
}): Promise<ApiResp<ComputerTask>> {
  return post('/client/computer/tasks', input)
}

export function getComputerTask(id: number): Promise<ApiResp<ComputerTaskDetail>> {
  return get(`/client/computer/tasks/${id}`)
}

export function updateComputerTask(
  id: number,
  input: {
    status?: ComputerTaskStatus
    summary?: string
    error?: string
    current_step?: number
  },
): Promise<ApiResp<ComputerTask>> {
  return patch(`/client/computer/tasks/${id}`, input)
}

export function addComputerAction(
  taskId: number,
  input: {
    step?: number
    action: string
    arguments?: Record<string, unknown>
    status?: 'running' | 'done' | 'error'
    result_summary?: string
    screenshot_path?: string
  },
): Promise<ApiResp<ComputerAction>> {
  return post(`/client/computer/tasks/${taskId}/actions`, input)
}
