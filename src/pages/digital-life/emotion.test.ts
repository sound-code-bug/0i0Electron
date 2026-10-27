import { describe, expect, it } from 'vitest'
import { inferConversationEmotion, inferDigitalLifeEmotion } from './emotion'

describe('digital life emotion inference', () => {
  it('maps warm dialogue to hugging or petting', () => {
    expect(inferDigitalLifeEmotion('抱抱我，今天想和你贴贴').expression).toBe(
      'asking_hug',
    )
    expect(inferDigitalLifeEmotion('今天和你聊天真开心，谢谢').expression).toBe(
      'petting',
    )
  })

  it('distinguishes tired and focused study dialogue', () => {
    expect(inferDigitalLifeEmotion('看书看到好累，想睡觉').expression).toBe(
      'study_tired',
    )
    expect(inferDigitalLifeEmotion('陪我一起复习这道题').expression).toBe(
      'study',
    )
  })

  it('uses escalating angry expressions', () => {
    expect(inferDigitalLifeEmotion('哼，有点烦').expression).toBe('annoyed_1')
    expect(inferDigitalLifeEmotion('气死我了，闭嘴').expression).toBe(
      'annoyed_3',
    )
  })

  it('ignores negated sadness and leans on the assistant response', () => {
    expect(inferDigitalLifeEmotion('别难过，没事的').expression).toBe('idle')
    expect(
      inferConversationEmotion('我今天有点累', '她安静地靠过来，眼角有一点委屈')
        .expression,
    ).toBe('crying')
  })
})
