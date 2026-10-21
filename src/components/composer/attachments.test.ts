import { describe, expect, it, vi } from 'vitest'

const { uploadChatFileMock } = vi.hoisted(() => ({
  uploadChatFileMock: vi.fn(),
}))

vi.mock('@/services/api/client-chat', () => ({
  uploadChatFile: uploadChatFileMock,
}))

import {
  createComposerAttachments,
  uploadComposerAttachment,
} from './attachments'

describe('composer attachment upload lifecycle', () => {
  it('marks a selected file as uploading and stores its server ID when upload completes', async () => {
    const file = new File(['card_no,status'], 'flow_wkcard.csv', {
      type: 'text/csv',
    })
    const [item] = createComposerAttachments([file])
    expect(item.uploadStatus).toBe('uploading')

    uploadChatFileMock.mockResolvedValueOnce({ id: 17 })
    const uploaded = await uploadComposerAttachment(item)

    expect(uploadChatFileMock).toHaveBeenCalledWith(file)
    expect(uploaded.uploadStatus).toBe('ready')
    expect(uploaded.serverId).toBe(17)
  })
})
