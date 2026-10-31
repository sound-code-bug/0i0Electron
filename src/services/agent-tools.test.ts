import { describe, expect, it } from 'vitest'

import { executeAgentTool, shouldRetryBrowserTool } from './agent-tools'
import { setAgentSystemPermission } from './system-permissions'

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

describe('agent tool system permissions', () => {
  it('blocks a revoked tool before it reaches the local executor', async () => {
    setAgentSystemPermission(92001, 'filesystem_read', false)

    const denied = await executeAgentTool(
      {
        tool_call_id: 'call-denied-read',
        name: 'desktop_read_file',
        arguments: '{"path":"C:\\\\secret.txt"}',
      },
      { agentId: 92001, conversationId: 'conversation-1' },
    )

    expect(JSON.parse(denied.content)).toMatchObject({
      ok: false,
      denied: true,
    })
  })
})
