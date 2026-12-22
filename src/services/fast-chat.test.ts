import { describe, expect, it } from 'vitest'

import { isObviousFastChat, isVoiceLowLatencyChat } from './fast-chat'

describe('fast chat keywords', () => {
  it('keeps greetings and ordinary voice small talk on the fast path', () => {
    expect(isObviousFastChat('好的')).toBe(true)
    expect(isObviousFastChat('在吗')).toBe(true)
    expect(isVoiceLowLatencyChat('今天好想你')).toBe(true)
    expect(isVoiceLowLatencyChat('你刚才在干嘛')).toBe(true)
  })

  it('sends image, weather, and skill requests through the full path', () => {
    for (const text of ['画个猫', '来一张海报', '换装给我看', '自拍一张', '今天下雨了吗', '用一下技能']) {
      expect(isObviousFastChat(text), text).toBe(false)
      expect(isVoiceLowLatencyChat(text), text).toBe(false)
    }
  })

  it('does not treat a task follow-up as a greeting', () => {
    expect(isObviousFastChat('嗯，继续')).toBe(false)
    expect(isVoiceLowLatencyChat('帮我看一下屏幕')).toBe(false)
  })
})
