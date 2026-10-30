import { beforeEach, describe, expect, it, vi } from 'vitest'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/utils/request', () => ({
  get,
  post: vi.fn(),
  put: vi.fn(),
}))

import { pollProactive } from './client-proactive'

describe('proactive polling request', () => {
  beforeEach(() => {
    get.mockReset()
    get.mockResolvedValue({
      status: 200,
      info: '暂无消息',
      data: { message: null },
    })
  })

  it('is silent, repeatable, and has its own timeout', async () => {
    await pollProactive('conversation-1')

    expect(get).toHaveBeenCalledWith(
      '/client/proactive/poll',
      { conversation_id: 'conversation-1' },
      {
        repeatable: true,
        skipErrorToast: true,
        skipReport: true,
        timeout: 30_000,
      },
    )
  })
})
