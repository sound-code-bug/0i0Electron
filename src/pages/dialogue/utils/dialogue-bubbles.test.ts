import { describe, expect, it } from 'vitest'

import {
  toDialogueMessages,
  toDialogueReplyLines,
} from './dialogue-data'

describe('dialogue message bubble grouping', () => {
  it('keeps a scheduled task report in one bubble', () => {
    const content = [
      '# 学习报告',
      '',
      '## 一、结论',
      '这里是结论。',
      '',
      '## 二、案例',
      '这里是案例正文。',
    ].join('\n')

    const messages = toDialogueMessages([
      {
        id: 1,
        role: 'assistant',
        content,
        created_at: '2026-10-30 21:12:20',
        msg_type: 'text',
        metadata: {
          trigger_type: 'scheduled_task',
        } as Record<string, unknown>,
      },
    ])

    expect(messages).toHaveLength(1)
    expect(messages[0]?.role).toBe('ai')
    expect(messages[0]?.role === 'ai' ? messages[0].lines : []).toEqual([
      content,
    ])
  })

  it('keeps long markdown replies in one bubble', () => {
    const content = `## 分析\n\n${'这是一段较长的分析内容。'.repeat(70)}`
    expect(toDialogueReplyLines(content)).toEqual([content])
  })

  it('still splits short roleplay replies into dialogue bubbles', () => {
    expect(
      toDialogueReplyLines('“第一句。”\n\n“第二句。”'),
    ).toEqual(['第一句。', '第二句。'])
  })

  it('caps roleplay replies at four bubbles and keeps overflow text', () => {
    const content = [
      '一',
      '二',
      '三',
      '四',
      '五',
      '六',
    ].join('\n')

    expect(toDialogueReplyLines(content)).toEqual([
      '一',
      '二',
      '三',
      '四\n五\n六',
    ])
  })
})
