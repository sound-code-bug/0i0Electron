import type { ApiResp } from '@/services/api/client-characters'
import { del, get, post } from '@/utils/request'

export type ScheduledTaskType = 'once' | 'daily' | 'weekly' | 'interval'
export type ScheduledTaskStatus =
  | 'active'
  | 'running'
  | 'awaiting_confirmation'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'failed'

export interface ScheduledTaskScheduleInput {
  delivery_mode?: 'message' | 'report'
  once_at?: string
  first_run_at?: string
  time?: string
  weekdays?: number[]
  interval_minutes?: number
}

export interface ScheduledTask {
  id: number
  title: string
  instruction: string
  schedule_type: ScheduledTaskType
  schedule: ScheduledTaskScheduleInput
  timezone: string
  research_query: string
  confirmation_required: boolean
  status: ScheduledTaskStatus
  next_run_at: string | null
  last_run_at: string | null
  last_confirmed_at: string | null
  last_result: string
  last_error: string
  run_count: number
  created_at: string | null
}

export interface CreateScheduledTaskInput {
  conversation_id: string
  title: string
  instruction: string
  schedule_type: ScheduledTaskType
  schedule: ScheduledTaskScheduleInput
  timezone?: string
  research_query?: string
  confirmation_required?: boolean
}

export function listScheduledTasks(
  conversationId?: string,
): Promise<ApiResp<{ data: ScheduledTask[] }>> {
  return get(
    '/client/scheduled-tasks',
    conversationId ? { conversation_id: conversationId } : undefined,
    { repeatable: true },
  )
}

export function createScheduledTask(
  input: CreateScheduledTaskInput,
): Promise<ApiResp<ScheduledTask>> {
  return post('/client/scheduled-tasks', input)
}

export function resolveScheduledTask(
  taskId: number,
  action: 'confirm' | 'cancel' | 'pause' | 'resume',
): Promise<ApiResp<ScheduledTask>> {
  return post(`/client/scheduled-tasks/${taskId}/resolve`, { action })
}

export function deleteScheduledTask(
  taskId: number,
): Promise<ApiResp<boolean>> {
  return del(`/client/scheduled-tasks/${taskId}`)
}

export function runScheduledTaskNow(
  taskId: number,
): Promise<ApiResp<ScheduledTask>> {
  return post(`/client/scheduled-tasks/${taskId}/run-now`)
}
