import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createSkill: vi.fn(),
  sendProactiveMessage: vi.fn(),
  sendMessageNotification: vi.fn(),
}))

vi.mock('@/services/api/client-characters', () => ({
  createSkill: mocks.createSkill,
}))
vi.mock('@/services/api/client-proactive', () => ({
  sendProactiveMessage: mocks.sendProactiveMessage,
}))
vi.mock('@/services/notification', () => ({
  sendMessageNotification: mocks.sendMessageNotification,
}))

import { executeClientActionTool } from './client-action-tools'

beforeEach(() => {
  mocks.createSkill.mockReset()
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

})
