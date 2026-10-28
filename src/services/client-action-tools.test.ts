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
    })
  })

  it('lets the current agent save its own local TTS profile', async () => {
    const storage = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
      dispatchEvent: vi.fn(),
    })
    vi.stubGlobal('CustomEvent', class {
      constructor(public type: string, public init?: unknown) {}
    })

    const result = await executeClientActionTool(
      {
        tool_call_id: 'call-agent-tts',
        name: 'configure_agent_tts',
        arguments: JSON.stringify({
          action: 'configure',
          enabled: true,
          auto_speak: true,
          speech: {
            endpoint: 'http://127.0.0.1:9880',
            protocol: 'openai',
            voice: 'female-01',
            model: 'local-tts',
          },
        }),
      },
      { conversationId: 'conv-voice', agentId: 672 },
    )

    const payload = JSON.parse(result.content)
    expect(payload).toMatchObject({
      ok: true,
      saved: true,
      agent_id: 672,
      config: {
        enabled: true,
        speech: {
          endpoint: 'http://127.0.0.1:9880',
          voice: 'female-01',
        },
      },
    })
    const stored = JSON.parse(storage.get('0i0-local-voice-config') ?? '{}')
    expect(stored.agentProfiles['672'].speech.endpoint).toBe(
      'http://127.0.0.1:9880',
    )
  })
})
