import { describe, expect, it, vi } from 'vitest'

const { getMock, uploadMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  uploadMock: vi.fn(),
}))

vi.mock('@/utils/request', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/request')>()
  return {
    ...actual,
    get: getMock,
    upload: uploadMock,
  }
})

import { getChatFilePreview, uploadChatFile } from './client-chat'

describe('uploadChatFile', () => {
  it('uses the axios-relative URL so the global /Api base is added only once', async () => {
    const file = new File(['card_no,status'], 'flow_wkcard.csv', {
      type: 'text/csv',
    })
    uploadMock.mockResolvedValueOnce({
      status: 200,
      info: '上传成功',
      data: {
        id: 7,
        name: 'flow_wkcard.csv',
        extension: 'csv',
        mime_type: 'text/csv',
        size: file.size,
        content_available: true,
        content_chars: 14,
        truncated: false,
      },
    })

    const result = await uploadChatFile(file)

    expect(uploadMock).toHaveBeenCalledWith(
      '/client/files/upload',
      file,
      expect.objectContaining({ config: expect.objectContaining({ timeout: 60000 }) }),
    )
    expect(result.id).toBe(7)
  })

  it('loads a file preview through the authenticated relative API path', async () => {
    getMock.mockResolvedValueOnce({
      status: 200,
      info: '获取成功',
      data: {
        id: 17,
        name: 'flow_wkcard.csv',
        extension: 'csv',
        mime_type: 'text/csv',
        size: 20,
        content_available: true,
        content_chars: 20,
        truncated: false,
        content: 'card_no,status\nWK01,active',
      },
    })

    const result = await getChatFilePreview(17)

    expect(getMock).toHaveBeenCalledWith(
      '/client/files/17/preview',
      undefined,
      { repeatable: true },
    )
    expect(result.content).toContain('WK01,active')
  })
})
