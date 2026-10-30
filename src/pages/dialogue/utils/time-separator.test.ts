import { describe, expect, it } from 'vitest'

import { toDialogueMessages } from './dialogue-data'
import {
  MESSAGE_TIME_SEPARATOR_GAP_MS,
  shouldShowMessageTimeSeparator,
} from './format'

describe('message time separators', () => {
  it('shows a separator before the first timestamped message', () => {
    expect(shouldShowMessageTimeSeparator(undefined, 1_000)).toBe(true)
  })

  it('hides separators for close messages', () => {
    expect(
      shouldShowMessageTimeSeparator(
        1_000,
        1_000 + MESSAGE_TIME_SEPARATOR_GAP_MS - 1,
      ),
    ).toBe(false)
  })

  it('shows a separator after five minutes without messages', () => {
    expect(
      shouldShowMessageTimeSeparator(
        1_000,
        1_000 + MESSAGE_TIME_SEPARATOR_GAP_MS,
      ),
    ).toBe(true)
  })

  it('does not render an invalid timestamp', () => {
    expect(shouldShowMessageTimeSeparator(1_000, undefined)).toBe(false)
    expect(shouldShowMessageTimeSeparator(1_000, Number.NaN)).toBe(false)
  })

  it('preserves the backend timestamp when loading history', () => {
    const createdAt = '2026-10-30T12:00:00+08:00'
    const messages = toDialogueMessages([
      {
        id: 1,
        role: 'assistant',
        content: '历史消息',
        created_at: createdAt,
        msg_type: 'text',
      },
    ])

    expect(messages[0]?.timestamp).toBe(new Date(createdAt).getTime())
  })
})
