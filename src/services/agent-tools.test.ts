import { describe, expect, it } from 'vitest'

import { shouldRetryBrowserTool } from './agent-tools'

function result(content: unknown) {
  return {
    tool_call_id: 'call-1',
    name: 'browser_search',
    arguments: '{}',
    content: typeof content === 'string' ? content : JSON.stringify(content),
  }
}

describe('browser tool retry policy', () => {
  it('retries transient page load failures', () => {
    expect(
      shouldRetryBrowserTool(result({ ok: false, error: '页面加载超时，请重试' })),
    ).toBe(true)
    expect(
      shouldRetryBrowserTool(
        result({ ok: false, error: '页面加载时，原工具执行连接已中断' }),
      ),
    ).toBe(true)
  })

  it('does not retry successful or validation failures', () => {
    expect(shouldRetryBrowserTool(result({ ok: true }))).toBe(false)
    expect(
      shouldRetryBrowserTool(result({ ok: false, error: '缺少搜索关键词' })),
    ).toBe(false)
    expect(shouldRetryBrowserTool(result('not-json'))).toBe(false)
  })
})
