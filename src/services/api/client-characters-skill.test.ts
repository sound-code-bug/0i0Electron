import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  del: vi.fn(),
  deleteLocalSkill: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  saveLocalSkill: vi.fn(),
}))

vi.mock('@/utils/request', () => ({
  del: mocks.del,
  get: vi.fn(),
  post: mocks.post,
  put: mocks.put,
  upload: vi.fn(),
}))

vi.mock('@/services/local-skills', () => ({
  deleteLocalSkill: mocks.deleteLocalSkill,
  saveLocalSkill: mocks.saveLocalSkill,
}))

import {
  createSkill,
  deleteMyCreatedSkill,
  updateMyCreatedSkill,
} from './client-characters'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saveLocalSkill.mockResolvedValue({ path: 'D:\\0i0\\skill\\7-demo\\SKILL.md' })
  mocks.deleteLocalSkill.mockResolvedValue('')
})

describe('client skill lifecycle', () => {
  it('creates the remote skill and writes the same instruction set locally', async () => {
    mocks.post.mockResolvedValue({
      status: 200,
      info: '创建成功',
      data: {
        skill_id: 7,
        name: '日报整理',
        created_by_agent_id: 672,
        body: '整理日报。',
        allowed_tools: ['desktop_read_file', 'desktop_write_file'],
      },
    })

    const result = await createSkill({
      name: '日报整理',
      agent_id: 672,
      conversation_id: 'conversation-718',
      description: '整理日报',
      body: '整理日报。',
      allowed_tools: ['desktop_read_file', 'desktop_write_file'],
    })

    expect(mocks.saveLocalSkill).toHaveBeenCalledWith(
      expect.objectContaining({
        skillId: 7,
        createdByAgentId: 672,
        allowedTools: ['desktop_read_file', 'desktop_write_file'],
      }),
    )
    expect(result.data.local_path).toContain('7-demo')
  })

  it('rewrites the local skill after an update', async () => {
    mocks.put.mockResolvedValue({
      status: 200,
      info: '保存成功',
      data: {
        skill_id: 7,
        name: '日报整理',
        created_by_agent_id: 672,
        body: '新版日报流程。',
        allowed_tools: ['terminal_exec'],
      },
    })

    await updateMyCreatedSkill(7, {
      body: '新版日报流程。',
      allowed_tools: ['terminal_exec'],
    })

    expect(mocks.saveLocalSkill).toHaveBeenCalledWith(
      expect.objectContaining({
        skillId: 7,
        body: '新版日报流程。',
        allowedTools: ['terminal_exec'],
      }),
    )
  })

  it('removes the local skill after a successful remote delete', async () => {
    mocks.del.mockResolvedValue({
      status: 200,
      info: '删除成功',
      data: true,
    })

    const result = await deleteMyCreatedSkill(7)

    expect(mocks.deleteLocalSkill).toHaveBeenCalledWith(7)
    expect(result.data).toEqual({ deleted: true })
  })
})
