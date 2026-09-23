import { describe, expect, it } from 'vitest'
import {
  MAX_IDENTICAL_TOOL_CALLS,
  repeatedToolCallResult,
  toolCallSignature,
} from './tool-loop'

describe('tool loop guard', () => {
  it('normalizes equivalent JSON arguments to one signature', () => {
    expect(
      toolCallSignature({
        name: 'browser_click',
        arguments: '{ "index": 3 }',
      }),
    ).toBe(
      toolCallSignature({
        name: 'browser_click',
        arguments: '{"index":3}',
      }),
    )
  })

  it('returns a recoverable result for repeated read-only calls', () => {
    const result = repeatedToolCallResult({
      tool_call_id: 'call-1',
      name: 'browser_snapshot',
      arguments: '{}',
    })

    expect(MAX_IDENTICAL_TOOL_CALLS).toBe(2)
    expect(result).toMatchObject({
      tool_call_id: 'call-1',
      name: 'browser_snapshot',
    })
    expect(JSON.parse(result.content)).toMatchObject({
      ok: false,
      repeated: true,
      error:
        '同一页面状态下的重复快照已跳过。请直接使用上一条快照中的 editable/input 和按钮 index 执行 browser_type 或 browser_click。',
    })
  })
})
