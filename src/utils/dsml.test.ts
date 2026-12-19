import { describe, expect, it } from 'vitest'

import { splitDsmlText } from './dsml'

describe('legacy select_capability markup', () => {
  it('strips old selector text without reviving a tool call', () => {
    const result = splitDsmlText(
      '我先看看。<selectcapability>{capability_groups:[files]}</selectcapability>',
    )

    expect(result.calls).toEqual([])
    expect(result.text).toBe('我先看看。')
  })

  it('strips bare selector pseudo-calls without executing them', () => {
    const result = splitDsmlText(
      '继续处理 select_capability {"capability_groups":["terminal"]} 然后回答。',
    )

    expect(result.calls).toEqual([])
    expect(result.text).toContain('继续处理')
    expect(result.text).not.toContain('select_capability')
  })
})
