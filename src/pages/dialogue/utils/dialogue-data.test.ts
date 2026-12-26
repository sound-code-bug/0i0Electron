import { describe, expect, it } from 'vitest'

import type { AiMessage } from '../data'
import {
  applyReasoningVisibility,
  endDialogueStreaming,
  toDialogueReplyLines,
} from './dialogue-data'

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


describe('toDialogueReplyLines', () => {
  it('hoists tool-generated images before reply text', () => {
    const content =
      '爸！成了成了！\n\n![自拍](/attach/ai-generated/20261226/a.jpg)\n\n新模型管用呀。'
    expect(toDialogueReplyLines(content)).toEqual([
      '![自拍](/attach/ai-generated/20261226/a.jpg)',
      '爸！成了成了！',
      '新模型管用呀。',
    ])
  })

  it('keeps non-generated images in place', () => {
    const content = '看这张\n\n![图](/attach/avatar/x.jpg)\n\n怎么样'
    expect(toDialogueReplyLines(content)[1]).toBe('![图](/attach/avatar/x.jpg)')
  })
})

describe('applyReasoningVisibility', () => {
  it('hides live or saved reasoning while preserving the answer and tool activity', () => {
    const message = {
      id: 2,
      role: 'ai',
      lines: ['Windows 11 家庭版。'],
      reasoning: '查到了系统版本，回答用户。',
      tools: [{ id: 'tool-1', name: 'computer_use', args: '{}', status: 'done' }],
    } as AiMessage
    const hidden = applyReasoningVisibility(message, false) as AiMessage
    expect(hidden.reasoning).toBeUndefined()
    expect(hidden.lines).toEqual(message.lines)
    expect(hidden.tools).toEqual(message.tools)
    expect((applyReasoningVisibility(message, true) as AiMessage).reasoning).toBe(message.reasoning)
  })
})
