import { describe, expect, it } from 'vitest'
import { applyToolRoundBudget, compactToolResultContent } from './tool-loop'

describe('联网搜索结果回传', () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({
    title: `来源 ${i}`,
    url: `https://example.org/search?q=${i}&page=1`,
    snippet: i === 0 ? '' : '摘要'.repeat(85),
    summary: '网页正文'.repeat(340),
  }))

  it('长摘要只保留一份，优先保留前五条完整来源', () => {
    const raw = JSON.stringify({ ok: true, results: rows })
    const content = compactToolResultContent(raw, 'web_search')
    const data = JSON.parse(content)
    expect(content.length).toBeLessThanOrEqual(4000)
    expect(data.total_results).toBe(9)
    expect(data.results.map((row: { url: string }) => row.url)).toEqual(rows.slice(0, 5).map(row => row.url))
    expect(data.results[0].snippet).toContain('网页正文')
    expect(data.results[1].snippet).toBe(rows[1].snippet)
  })

  it('多工具共享预算时仍能解析来源，空间不足则返回明确失败', () => {
    const search = {
      tool_call_id: 'search', name: 'web_search', arguments: '{}',
      content: compactToolResultContent(JSON.stringify({ ok: true, results: rows }), 'web_search'),
    }
    const other = { ...search, tool_call_id: 'other', name: 'web_fetch', content: 'x'.repeat(7400) }
    const [limited] = applyToolRoundBudget([search, other])
    expect(JSON.parse(limited.content).results[0].url).toBe(rows[0].url)
    expect(limited.content.length).toBeLessThanOrEqual(600)
    const [omitted] = applyToolRoundBudget([search, other], 7420)
    expect(JSON.parse(omitted.content).ok).toBe(false)
    expect(omitted.tool_call_id).toBe('search')
  })
})
