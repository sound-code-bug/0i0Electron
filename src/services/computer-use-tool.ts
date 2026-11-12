import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  addComputerAction,
  createComputerTask,
  nextComputerStep,
  updateComputerTask,
} from '@/services/api/computer-use'
import { riskLabel, riskForDesktopAction } from '@/services/computer-use-policy'
import { ensureToolApproval } from '@/services/interaction-tools'
import {
  clearComputerTaskControl,
  isComputerTaskCancelled,
  isComputerTaskPaused,
} from '@/services/computer-use-control'

/**
 * 自主 Computer Use 循环：Observe → Plan → Act → Verify → Repeat。
 *
 * 每一轮把当前截图交给后端视觉规划模型，拿到一个动作后在本机执行；
 * 下一轮重新截图，由同一个模型验证结果并决定下一步。任务和每一步动作
 * 都写入 computer_tasks / computer_actions。
 */
export const COMPUTER_USE_TOOL = {
  type: 'function',
  function: {
    name: 'computer_use',
    description:
      '自主完成一个电脑操作目标：循环截图 → 视觉规划 → 执行鼠标/键盘/窗口动作 → 再截图验证，直到完成或失败。用户给出多步桌面任务（打开软件、整理文件、在应用里完成一系列操作）时优先使用。每一步都会记录到电脑操作任务。需要已配置视觉模型。',
    parameters: {
      type: 'object',
      properties: {
        goal: {
          type: 'string',
          description: '要完成的完整目标，例如“打开微信，给资深前端交流群发送：大家好”',
        },
        max_steps: {
          type: 'number',
          description: '最多执行多少步，默认 20，上限 40',
        },
        model_id: {
          type: 'number',
          description: '可选：指定视觉模型 ID；不传则使用服务端配置的 VLM',
        },
        dry_run: {
          type: 'boolean',
          description: '只规划不执行，返回下一步动作；用于让用户确认高风险任务',
        },
        allow_high_risk: {
          type: 'boolean',
          description:
            '仅在用户明确确认后设为 true，允许执行启动程序、关闭窗口、写剪贴板等高风险动作',
        },
      },
      required: ['goal'],
    },
  },
} as const

interface DesktopToolResult {
  ok?: boolean
  error?: string
  data?: {
    image?: string
    width?: number
    height?: number
    [key: string]: unknown
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function summarize(value: unknown): string {
  try {
    return JSON.stringify(value).slice(0, 300)
  } catch {
    return String(value).slice(0, 300)
  }
}

export async function executeComputerUseTool(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: {
    conversationId?: string
    agentId?: number
    goal?: string
    signal?: AbortSignal
  },
): Promise<ToolResultPayload> {
  let args: {
    goal?: string
    max_steps?: number
    model_id?: number
    dry_run?: boolean
    allow_high_risk?: boolean
  } = {}
  try {
    args = JSON.parse(call.arguments || '{}')
  } catch {
    args = {}
  }
  const goal = String(args.goal ?? context?.goal ?? '').trim()
  const maxSteps = Math.max(1, Math.min(40, Number(args.max_steps) || 20))
  const desktop = typeof window !== 'undefined' ? window.desktopTools : undefined

  if (!goal) {
    return result(call, { ok: false, error: '缺少 goal' })
  }
  if (!desktop) {
    return result(call, { ok: false, error: '电脑操作仅在桌面客户端可用' })
  }

  const taskResponse = await createComputerTask({
    goal,
    agent_id: context?.agentId,
    max_steps: maxSteps,
  }).catch(() => null)
  const taskId =
    taskResponse && taskResponse.status === 200 ? taskResponse.data?.id : undefined

  const history: Array<Record<string, unknown>> = []
  let lastImage: string | undefined
  let lastSummary = ''

  try {
    for (let step = 1; step <= maxSteps; step += 1) {
      if (context?.signal?.aborted) throw new Error('用户已停止电脑操作')

      if (taskId && isComputerTaskCancelled(taskId)) {
        clearComputerTaskControl(taskId)
        await updateComputerTask(taskId, {
          status: 'cancelled',
          summary: '用户终止了任务',
        }).catch(() => undefined)
        return result(call, {
          ok: false,
          cancelled: true,
          task_id: taskId,
          steps: step - 1,
          error: '用户终止了电脑操作任务',
        })
      }

      while (taskId && isComputerTaskPaused(taskId)) {
        if (isComputerTaskCancelled(taskId)) break
        await sleep(1000)
      }

      const shot = (await desktop.tool('desktop_control', {
        action: 'screenshot',
      })) as DesktopToolResult
      if (!shot?.ok || !shot.data?.image) {
        throw new Error(shot?.error || '截图失败')
      }
      lastImage = shot.data.image

      const plan = await nextComputerStep({
        goal,
        screenshot: shot.data.image,
        history,
        model_id: args.model_id,
      })
      let decision = plan.data
      if (plan.status !== 200 || !decision) {
        // 没有配置 VLM 时退回 OCR 文本 + 文字模型规划。
        const detail = String(plan.info ?? '')
        if (!/视觉模型|VLM/i.test(detail)) {
          throw new Error(detail || '视觉模型没有返回下一步')
        }
        const ocr = (await desktop.tool('desktop_control', {
          action: 'ocr',
        })) as DesktopToolResult & {
          data?: { text?: string; lines?: Array<Record<string, unknown>> }
        }
        const ocrText = String(ocr?.data?.text ?? '').trim()
        if (!ocrText) {
          throw new Error(`${detail}；OCR 也没有识别到文字`)
        }
        // 文字规划器需要行/词坐标，不能只给纯文本。
        const ocrContext = JSON.stringify({
          text: ocrText,
          lines: (ocr?.data?.lines ?? []).slice(0, 120),
        })
        const textPlan = await nextComputerStep({
          goal,
          screenshot: shot.data.image,
          history,
          model_id: args.model_id,
          text_context: ocrContext,
        })
        if (textPlan.status !== 200 || !textPlan.data) {
          throw new Error(textPlan.info || '文字规划模型没有返回下一步')
        }
        decision = textPlan.data
      }
      lastSummary = decision.reason || decision.expect || ''
      history.push({
        step,
        action: 'plan',
        reason: decision.reason,
        expect: decision.expect,
      })

      if (decision.done || decision.action === 'done') {
        if (taskId) {
          await updateComputerTask(taskId, {
            status: 'done',
            current_step: step,
            summary: lastSummary || '任务完成',
          }).catch(() => undefined)
          clearComputerTaskControl(taskId)
        }
        return result(
          call,
          {
            ok: true,
            done: true,
            task_id: taskId,
            steps: step,
            summary: lastSummary || '任务完成',
            model: decision.model,
          },
          lastImage,
        )
      }

      if (args.dry_run) {
        if (taskId) {
          await updateComputerTask(taskId, {
            status: 'paused',
            current_step: step,
            summary: `待确认：${decision.action} ${summarize(decision.arguments)}`,
          }).catch(() => undefined)
        }
        return result(call, {
          ok: true,
          dry_run: true,
          task_id: taskId,
          action: decision.action,
          arguments: decision.arguments,
          risk: riskForDesktopAction(decision.action, decision.arguments),
          reason: decision.reason,
          expect: decision.expect,
        })
      }

      const actionArguments = {
        action: decision.action,
        ...(decision.arguments ?? {}),
      }
      const risk = riskForDesktopAction(
        decision.action,
        decision.arguments ?? {},
      )
      if (risk === 'high' && !args.allow_high_risk) {
        // 高风险动作逐步交给现有审批系统；完全访问模式下会自动放行。
        const denied = await ensureToolApproval(
          {
            tool_call_id: `${call.tool_call_id}-step-${step}`,
            name: 'desktop_control',
            arguments: JSON.stringify(actionArguments),
          },
          {
            conversationId: context?.conversationId,
            supportsInteraction: true,
            signal: context?.signal,
          },
        )
        if (denied) {
          if (taskId) {
            await updateComputerTask(taskId, {
              status: 'cancelled',
              summary: `用户拒绝了${riskLabel(risk)}动作：${decision.action}`,
            }).catch(() => undefined)
            clearComputerTaskControl(taskId)
          }
          return denied
        }
      }

      const actionResult = (await desktop.tool(
        'desktop_control',
        actionArguments,
      )) as DesktopToolResult

      const ok = actionResult?.ok !== false
      const summary = ok
        ? summarize(actionResult?.data ?? {})
        : String(actionResult?.error ?? '执行失败')

      if (decision.action !== 'screenshot') {
        history.push({
          step,
          action: decision.action,
          arguments: decision.arguments,
          ok,
          summary,
        })
      }

      if (taskId) {
        await addComputerAction(taskId, {
          step,
          action: decision.action,
          arguments: decision.arguments,
          status: ok ? 'done' : 'error',
          result_summary: summary,
        }).catch(() => undefined)
        await updateComputerTask(taskId, { current_step: step }).catch(
          () => undefined,
        )
      }

      if (!ok) {
        // 失败不立刻终止：下一轮重新截图，让规划器根据新画面调整。
        await sleep(900)
        continue
      }
      await sleep(700)
    }

    if (taskId) {
      await updateComputerTask(taskId, {
        status: 'failed',
        summary: `达到最大步数 ${maxSteps}，任务未确认完成`,
      }).catch(() => undefined)
      clearComputerTaskControl(taskId)
    }
    return result(
      call,
      {
        ok: false,
        done: false,
        task_id: taskId,
        steps: maxSteps,
        error: `达到最大步数 ${maxSteps}，任务仍未确认完成。请缩小目标后重试。`,
      },
      lastImage,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (taskId) {
      await updateComputerTask(taskId, {
        status: 'failed',
        error: message,
      }).catch(() => undefined)
      clearComputerTaskControl(taskId)
    }
    return result(call, { ok: false, error: message, task_id: taskId }, lastImage)
  }
}

function result(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: Record<string, unknown>,
  image?: string,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
    ...(image ? { clientImages: [image] } : {}),
  }
}
