import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  loadAgentMemory: vi.fn(),
  saveAgentMemory: vi.fn(),
  clientFetch: vi.fn(),
  getAgentMemories: vi.fn(),
  hermesLoad: vi.fn(),
}))

vi.mock('@/services/agent-memory', () => ({
  loadAgentMemory: mocks.loadAgentMemory,
  saveAgentMemory: mocks.saveAgentMemory,
}))
vi.mock('@/services/api/index', () => ({
  clientFetch: mocks.clientFetch,
}))
vi.mock('@/services/api/client-settings', () => ({
  getAgentMemories: mocks.getAgentMemories,
}))
vi.mock('@/services/hermes-memory', () => ({
  hermesMemory: {
    load: mocks.hermesLoad,
  },
}))

import { distillSoul } from './soul-distill'

beforeEach(() => {
  mocks.loadAgentMemory.mockReset()
  mocks.saveAgentMemory.mockReset()
  mocks.clientFetch.mockReset()
  mocks.getAgentMemories.mockReset()
  mocks.hermesLoad.mockReset()

  mocks.loadAgentMemory.mockResolvedValue({
    content: '# 大肥鱼\n\n## 性格\n直接',
  })
  mocks.hermesLoad.mockResolvedValue([
    {
      category: 'preference',
      content: '用户偏好简洁回答',
      referenceCount: 3,
    },
  ])
  mocks.getAgentMemories.mockResolvedValue({
    data: {
      items: [
        {
          agentId: 672,
          agentName: '大肥鱼',
          category: 'knowledge',
          content: 'RAG 文档需要保留来源',
          importance: 5,
          memoryKey: 'agent_learning',
        },
        {
          agentId: 672,
          agentName: '大肥鱼',
          category: 'relationship',
          content: '关系状态不应复制',
          importance: 5,
          memoryKey: 'relationship_state',
        },
      ],
      total: 2,
    },
  })
  mocks.clientFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        reply: '# 大肥鱼\n\n## 性格\n直接、可靠\n\n## 表达\n简洁',
      },
    }),
  })
  mocks.saveAgentMemory.mockResolvedValue(undefined)
})

describe('soul distillation', () => {
  it('combines local facts, server learning and the latest turn', async () => {
    const saved = await distillSoul(
      '672-大肥鱼',
      '用户：帮我查资料\nAI：已完成',
      {
        agentId: 672,
        conversationId: 'conversation-672',
      },
    )

    const request = mocks.clientFetch.mock.calls[0][1] as RequestInit
    const body = JSON.parse(String(request.body)) as {
      message: string
      agent_id: number
      uuid: string
    }

    expect(body.agent_id).toBe(672)
    expect(body.uuid).toBe('conversation-672')
    expect(body.message).toContain('用户偏好简洁回答')
    expect(body.message).toContain('RAG 文档需要保留来源')
    expect(body.message).not.toContain('关系状态不应复制')
    expect(body.message).toContain('不要复制进 SOUL.md')
    expect(saved).toContain('直接、可靠')
    expect(mocks.saveAgentMemory).toHaveBeenCalledWith(
      '672-大肥鱼',
      expect.stringContaining('直接、可靠'),
    )
  })
})
