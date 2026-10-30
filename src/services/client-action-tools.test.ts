import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createSkill: vi.fn(),
  createScheduledTask: vi.fn(),
  saveAgentLearning: vi.fn(),
  listScheduledTasks: vi.fn(),
  resolveScheduledTask: vi.fn(),
  sendProactiveMessage: vi.fn(),
  sendProgressMessage: vi.fn(),
  sendMessageNotification: vi.fn(),
}))

vi.mock('@/services/api/client-characters', () => ({
  createSkill: mocks.createSkill,
}))
vi.mock('@/services/api/client-proactive', () => ({
  sendProactiveMessage: mocks.sendProactiveMessage,
  sendProgressMessage: mocks.sendProgressMessage,
}))
vi.mock('@/services/api/client-scheduled-tasks', () => ({
  createScheduledTask: mocks.createScheduledTask,
  listScheduledTasks: mocks.listScheduledTasks,
  resolveScheduledTask: mocks.resolveScheduledTask,
}))
vi.mock('@/services/api/client-agent-learning', () => ({
  saveAgentLearning: mocks.saveAgentLearning,
}))
vi.mock('@/services/notification', () => ({
  sendMessageNotification: mocks.sendMessageNotification,
}))

import { executeClientActionTool } from './client-action-tools'

beforeEach(() => {
  mocks.createSkill.mockReset()
  mocks.createScheduledTask.mockReset()
  mocks.saveAgentLearning.mockReset()
  mocks.listScheduledTasks.mockReset()
  mocks.resolveScheduledTask.mockReset()
  mocks.sendProactiveMessage.mockReset()
  mocks.sendProgressMessage.mockReset()
  mocks.sendMessageNotification.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('client action tools', () => {
  it('saves reusable knowledge through the private agent endpoint', async () => {
    mocks.saveAgentLearning.mockResolvedValue({
      status: 200,
      info: '学习内容已保存',
      data: {
        memory: {
          id: 91,
          title: 'RAG 踩坑经验',
        },
      },
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-learning',
        name: 'save_agent_learning',
        arguments: JSON.stringify({
          title: 'RAG 踩坑经验',
          summary: '分段前保留标题层级，召回时保留来源。',
          category: 'research',
          sources: [{ title: '案例', url: 'https://example.com/case' }],
          tags: ['RAG', 'Agent'],
          importance: 5,
        }),
      },
      {
        agentId: 672,
        conversationId: 'conversation-718',
      },
    )

    expect(mocks.saveAgentLearning).toHaveBeenCalledWith(
      expect.objectContaining({
        conversation_id: 'conversation-718',
        title: 'RAG 踩坑经验',
        category: 'research',
        importance: 5,
      }),
    )
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      memory_id: 91,
    })
  })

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
        allowed_tools: ['terminal_exec'],
        local_path: 'H:\\0i0\\0i0Electron\\skill\\7-测试技能\\SKILL.md',
      },
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-skill',
        name: 'create_client_skill',
        arguments: JSON.stringify({
          name: '测试技能',
          description: '测试',
          body: '执行测试步骤。',
          allowed_tools: ['terminal_exec'],
          tags: ['测试'],
        }),
      },
      {
        agentId: 672,
        conversationId: 'conversation-718',
      },
    )

    expect(mocks.createSkill).toHaveBeenCalledOnce()
    expect(mocks.createSkill).toHaveBeenCalledWith(
      expect.objectContaining({
        agent_id: 672,
        conversation_id: 'conversation-718',
        allowed_tools: ['terminal_exec'],
      }),
    )
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      skill_id: 7,
      local_path:
        'H:\\0i0\\0i0Electron\\skill\\7-测试技能\\SKILL.md',
      enabled: true,
      instructions: '执行测试步骤。',
      allowed_tools: ['terminal_exec'],
    })
  })

  it('shows a progress message without creating an unread proactive notification', async () => {
    mocks.sendProgressMessage.mockResolvedValue({
      status: 200,
      info: '发送成功',
      data: {
        message_id: 32,
        conversation_uuid: 'conv-32',
        content: '找到音色了，正在测试',
        created_at: '2026-10-28 12:00:01',
      },
    })
    const dispatchEvent = vi.fn()
    vi.stubGlobal('window', { dispatchEvent })
    vi.stubGlobal('CustomEvent', class {
      constructor(public type: string, public init?: unknown) {}
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-progress',
        name: 'send_progress_message',
        arguments: JSON.stringify({ content: '找到音色了，正在测试' }),
      },
      { conversationId: 'conv-32' },
    )

    expect(mocks.sendProgressMessage).toHaveBeenCalledWith(
      'conv-32',
      '找到音色了，正在测试',
    )
    expect(mocks.sendMessageNotification).not.toHaveBeenCalled()
    expect(dispatchEvent).toHaveBeenCalledOnce()
    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      message_id: 32,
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

  it('keeps direct-message delivery mode for delayed proactive messages', async () => {
    mocks.createScheduledTask.mockResolvedValue({
      status: 200,
      info: '定时任务已创建',
      data: {
        id: 43,
        title: '两分钟后主动说一句',
        status: 'active',
        next_run_at: '2026-10-31T01:02:00+00:00',
      },
    })

    await executeClientActionTool(
      {
        tool_call_id: 'call-delayed-message',
        name: 'create_scheduled_task',
        arguments: JSON.stringify({
          title: '两分钟后主动说一句',
          instruction: '到点后说一句自然、简短的话。',
          schedule_type: 'once',
          schedule: {
            delivery_mode: 'message',
            once_at: '2026-10-31T09:02:00+08:00',
          },
          confirmation_required: false,
        }),
      },
      { conversationId: 'conv-43' },
    )

    expect(mocks.createScheduledTask).toHaveBeenCalledWith(
      expect.objectContaining({
        schedule_type: 'once',
        schedule: expect.objectContaining({
          delivery_mode: 'message',
          once_at: '2026-10-31T09:02:00+08:00',
        }),
        confirmation_required: false,
      }),
    )
  })

})
