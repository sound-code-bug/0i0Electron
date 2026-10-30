import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createSkill: vi.fn(),
  createScheduledTask: vi.fn(),
  listScheduledTasks: vi.fn(),
  resolveScheduledTask: vi.fn(),
  sendProactiveMessage: vi.fn(),
  sendMessageNotification: vi.fn(),
}))

vi.mock('@/services/api/client-characters', () => ({
  createSkill: mocks.createSkill,
}))
vi.mock('@/services/api/client-proactive', () => ({
  sendProactiveMessage: mocks.sendProactiveMessage,
}))
vi.mock('@/services/api/client-scheduled-tasks', () => ({
  createScheduledTask: mocks.createScheduledTask,
  listScheduledTasks: mocks.listScheduledTasks,
  resolveScheduledTask: mocks.resolveScheduledTask,
}))
vi.mock('@/services/notification', () => ({
  sendMessageNotification: mocks.sendMessageNotification,
}))

import { executeClientActionTool } from './client-action-tools'

beforeEach(() => {
  mocks.createSkill.mockReset()
  mocks.createScheduledTask.mockReset()
  mocks.listScheduledTasks.mockReset()
  mocks.resolveScheduledTask.mockReset()
  mocks.sendProactiveMessage.mockReset()
  mocks.sendMessageNotification.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('client action tools', () => {
  it('sends a proactive message to the current conversation', async () => {
    mocks.sendProactiveMessage.mockResolvedValue({
      status: 200,
      info: '发送成功',
      data: {
        message_id: 31,
        conversation_uuid: 'conv-31',
        content: '该休息了',
        created_at: '2026-10-28 12:00:00',
      },
    })
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { dispatchEvent })
    vi.stubGlobal('CustomEvent', class {
      constructor(public type: string, public init?: unknown) {}
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-proactive',
        name: 'send_proactive_message',
        arguments: JSON.stringify({ content: '该休息了' }),
      },
      { conversationId: 'conv-31' },
    )

    expect(mocks.sendProactiveMessage).toHaveBeenCalledWith('conv-31', '该休息了')
    expect(dispatchEvent).toHaveBeenCalledOnce()
    expect(mocks.sendMessageNotification).toHaveBeenCalledOnce()
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      message_id: 31,
    })
  })

  it('returns the local path after creating a skill', async () => {
    mocks.createSkill.mockResolvedValue({
      status: 200,
      info: '创建成功',
      data: {
        skill_id: 7,
        name: '测试技能',
        local_path: 'H:\\0i0\\0i0Electron\\skill\\7-测试技能\\SKILL.md',
      },
    })

    const result = await executeClientActionTool({
      tool_call_id: 'call-skill',
      name: 'create_client_skill',
      arguments: JSON.stringify({
        name: '测试技能',
        description: '测试',
        body: '执行测试步骤。',
        tags: ['测试'],
      }),
    })

    expect(mocks.createSkill).toHaveBeenCalledOnce()
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      skill_id: 7,
      local_path:
        'H:\\0i0\\0i0Electron\\skill\\7-测试技能\\SKILL.md',
      enabled: true,
      instructions: '执行测试步骤。',
    })
  })

  it('creates a scheduled task in the current conversation', async () => {
    mocks.createScheduledTask.mockResolvedValue({
      status: 200,
      info: '定时任务已创建',
      data: {
        id: 42,
        title: '每日案例升级方案',
        status: 'active',
        next_run_at: '2026-10-31T01:00:00+00:00',
      },
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-schedule',
        name: 'create_scheduled_task',
        arguments: JSON.stringify({
          title: '每日案例升级方案',
          instruction: '整理网上案例并输出升级建议',
          schedule_type: 'daily',
          schedule: { time: '09:00' },
          timezone: 'Asia/Shanghai',
          research_query: 'AI 客服 升级案例',
          confirmation_required: true,
        }),
      },
      { conversationId: 'conv-42' },
    )

    expect(mocks.createScheduledTask).toHaveBeenCalledWith(
      expect.objectContaining({
        conversation_id: 'conv-42',
        schedule_type: 'daily',
        schedule: expect.objectContaining({ time: '09:00' }),
        confirmation_required: true,
      }),
    )
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      task: { id: 42, status: 'active' },
    })
  })

})
