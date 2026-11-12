import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  addComputerAction,
  createComputerTask,
  updateComputerTask,
  type ComputerTaskStatus,
} from '@/services/api/computer-use'

/**
 * 把 desktop_control / wechat_send 的每次调用记到 Computer Use 任务里。
 *
 * 任务按会话懒创建：第一次桌面操作时创建，后续动作追加；会话这一轮结束时
 * 标记完成。记录失败不影响实际操作。
 */

interface ActiveTask {
  taskId: number
  promise: Promise<number | null>
}

const tasksByConversation = new Map<string, ActiveTask>()

function summarizeResult(result: ToolResultPayload): {
  ok: boolean
  summary: string
} {
  try {
    const payload = JSON.parse(result.content) as {
      ok?: boolean
      error?: string
      data?: Record<string, unknown>
    }
    const ok = payload.ok !== false
    const parts: string[] = [ok ? '成功' : '失败']
    if (payload.error) parts.push(String(payload.error).slice(0, 300))
    if (payload.data && typeof payload.data === 'object') {
      const keys = Object.keys(payload.data)
        .filter((key) => key !== 'image')
        .slice(0, 8)
      if (keys.length) parts.push(keys.join(', '))
    }
    return { ok, summary: parts.join('：') }
  } catch {
    return { ok: true, summary: result.content.slice(0, 300) }
  }
}

function sanitizeArguments(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return {}
    const copy: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (key === 'image') continue
      if (typeof value === 'string' && value.length > 500) {
        copy[key] = `${value.slice(0, 500)}…`
      } else {
        copy[key] = value
      }
    }
    return copy
  } catch {
    return {}
  }
}

async function ensureTask(
  conversationId: string,
  goal: string,
  agentId?: number,
): Promise<number | null> {
  const existing = tasksByConversation.get(conversationId)
  if (existing) return existing.promise

  const promise = createComputerTask({
    goal: goal || '电脑操作任务',
    conversation_id: Number(conversationId) || undefined,
    agent_id: agentId,
    max_steps: 80,
  })
    .then((response) => (response?.status === 200 ? response.data?.id ?? null : null))
    .catch(() => null)

  tasksByConversation.set(conversationId, { taskId: 0, promise })
  const taskId = await promise
  if (taskId) {
    tasksByConversation.set(conversationId, { taskId, promise })
  } else {
    tasksByConversation.delete(conversationId)
  }
  return taskId
}

export function recordComputerUseAction(
  call: { tool_call_id: string; name: string; arguments: string },
  result: ToolResultPayload,
  context?: { conversationId?: string; agentId?: number; goal?: string },
): void {
  const conversationId = context?.conversationId
  if (!conversationId) return
  if (call.name !== 'desktop_control' && call.name !== 'wechat_send') return

  void (async () => {
    try {
      const taskId = await ensureTask(
        conversationId,
        context?.goal ?? '',
        context?.agentId,
      )
      if (!taskId) return
      const { ok, summary } = summarizeResult(result)
      await addComputerAction(taskId, {
        action: call.name === 'wechat_send' ? 'wechat_send' : String(
          (JSON.parse(call.arguments || '{}') as { action?: string }).action ??
            'desktop_control',
        ),
        arguments: sanitizeArguments(call.arguments),
        status: ok ? 'done' : 'error',
        result_summary: summary,
      })
    } catch {
      // 任务记录失败不影响桌面操作。
    }
  })()
}

export function finishComputerUseTask(
  conversationId: string,
  status: ComputerTaskStatus = 'done',
  summary?: string,
): void {
  const active = tasksByConversation.get(conversationId)
  if (!active) return
  tasksByConversation.delete(conversationId)
  void (async () => {
    try {
      const taskId = active.taskId || (await active.promise)
      if (!taskId) return
      await updateComputerTask(taskId, {
        status,
        summary: summary?.slice(0, 4000),
      })
    } catch {
      // 忽略
    }
  })()
}
