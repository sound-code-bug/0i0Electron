import { describe, expect, it } from 'vitest'

import type { AiMessage } from '../data'
import { endDialogueStreaming } from './dialogue-data'

describe('endDialogueStreaming', () => {
  it('keeps cached running tools while server history is still syncing', () => {
    const messages = [
      {
        id: 1,
        role: 'ai',
        lines: ['我看看天气。'],
        streaming: true,
        tools: [
          {
            id: 'weather-call',
            name: 'weather_now',
            args: '{}',
            status: 'running',
          },
        ],
      },
    ] as AiMessage[]

    const result = endDialogueStreaming(messages, true)
    const resultMessage = result[0] as AiMessage
    const tool = resultMessage.tools?.[0]

    expect(resultMessage.streaming).toBe(false)
    expect(tool?.status).toBe('running')
    expect(tool?.result).toBeUndefined()
  })

  it('marks running tools interrupted when history sync actually fails', () => {
    const messages = [
      {
        id: 1,
        role: 'ai',
        lines: ['我看看天气。'],
        streaming: false,
        tools: [
          {
            id: 'weather-call',
            name: 'weather_now',
            args: '{}',
            status: 'running',
          },
        ],
      },
    ] as AiMessage[]

    const result = endDialogueStreaming(messages)
    const tool = (result[0] as AiMessage).tools?.[0]

    expect(tool?.status).toBe('error')
    expect(tool?.result).toContain('对话已结束')
  })
})
