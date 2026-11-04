import { describe, expect, it } from 'vitest'
import { splitWechatReply, WECHAT_REPLY_MAX_PARTS } from './wechat-reply'

describe('splitWechatReply', () => {
  it('按句子拆成多条微信气泡', () => {
    expect(splitWechatReply('他去开门。外面在下雨。她笑了。')).toEqual([
      '他去开门。',
      '外面在下雨。',
      '她笑了。',
    ])
  })

  it('空行分段同样会拆开', () => {
    expect(splitWechatReply('收到，测试—\n\n这次测什么？')).toEqual([
      '收到，测试—',
      '这次测什么？',
    ])
  })

  it('单句回复保持一条', () => {
    expect(splitWechatReply('好的，我在。')).toEqual(['好的，我在。'])
  })

  it('保留句末引号与省略号', () => {
    expect(splitWechatReply('「你回来了。」他抬头……外面很安静。')).toEqual([
      '「你回来了。」',
      '他抬头……',
      '外面很安静。',
    ])
  })

  it('去掉首尾空白与空段落', () => {
    expect(splitWechatReply('\n\n第一段\n\n\n第二段\n\n')).toEqual([
      '第一段',
      '第二段',
    ])
  })

  it('超过上限时合并多余句子，避免刷屏', () => {
    const text = Array.from({ length: 9 }, (_, i) => `第${i + 1}句。`).join('')
    const parts = splitWechatReply(text)
    expect(parts).toHaveLength(WECHAT_REPLY_MAX_PARTS)
    expect(parts[parts.length - 1]).toContain('第9句')
  })

  it('空文本返回空数组', () => {
    expect(splitWechatReply('   ')).toEqual([])
  })
})
