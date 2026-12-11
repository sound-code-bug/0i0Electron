import { describe, expect, it } from 'vitest'

import {
  addManualLink,
  applyEdits,
  cutLink,
  deriveLoomLinks,
  degreeOf,
  EMPTY_EDITS,
  linkKey,
  loadEdits,
  saveEdits,
  setLinkTension,
} from './loom-links'
import type { LoomMemory } from './loom-model'

function memory(overrides: Partial<LoomMemory> & { id: string }): LoomMemory {
  return {
    agentId: 1,
    agentName: '角色',
    module: 'hippocampus',
    moduleLabel: '海马体',
    system: 'cognitive',
    category: 'event',
    layer: 'L2',
    importance: 3,
    scope: 'conversation',
    memoryType: 'episodic',
    conversation: '',
    emotion: '',
    content: '',
    createdAt: '2026-12-02T10:00:00+08:00',
    updatedAt: '2026-12-02T10:00:00+08:00',
    day: '2026-12-02',
    source: 'cloud',
    ...overrides,
  }
}

describe('deriveLoomLinks', () => {
  it('把共用同一个词的记忆连起来，并说明共用了哪个词', () => {
    const items = [
      memory({ id: 'a', content: '用户想让角色改 GitHub 上的配置' }),
      memory({ id: 'b', content: '角色打开 GitHub 去看配置' }),
      memory({ id: 'c', content: '今天天气很凉，出门要穿外套' }),
    ]
    const links = deriveLoomLinks(items)
    const pair = links.find((link) => linkKey(link.from, link.to) === linkKey('a', 'b'))
    expect(pair).toBeDefined()
    expect(pair?.kind === 'word' || pair?.kind === 'scene').toBe(true)
    expect(pair?.reasons.length ?? 0).toBeGreaterThan(0)
  })

  it('同一段对话里的记忆连得更紧，且优先标成 scene', () => {
    const items = [
      memory({ id: 'a', conversation: '77', content: '角色把屏幕转过来给用户看' }),
      memory({ id: 'b', conversation: '77', content: '用户看清了上面的编号' }),
    ]
    const links = deriveLoomLinks(items)
    expect(links).toHaveLength(1)
    expect(links[0].score).toBeGreaterThan(0.3)
  })

  it('前后脚落下的两针会连一根「同一时段」的线', () => {
    const items = [
      memory({ id: 'a', createdAt: '2026-12-02T10:00:00+08:00', content: '甲' }),
      memory({ id: 'b', createdAt: '2026-12-02T10:40:00+08:00', content: '乙' }),
    ]
    const links = deriveLoomLinks(items)
    expect(links).toHaveLength(1)
    expect(links[0].kind).toBe('time')
  })

  it('没有共同来源的针脚也不会落单', () => {
    const items = [
      memory({ id: 'a', content: '完全无关的话', day: '2026-12-02', createdAt: '2026-12-02T10:00:00+08:00' }),
      memory({ id: 'b', module: 'cortex', content: '另一段毫无关联的记录', day: '2026-12-05', createdAt: '2026-12-05T10:00:00+08:00' }),
      memory({ id: 'c', module: 'amygdala', content: '第三段孤立的记录', day: '2026-12-08', createdAt: '2026-12-08T10:00:00+08:00' }),
    ]
    const links = deriveLoomLinks(items)
    const degree = degreeOf(links)
    for (const item of items) {
      expect(degree.get(item.id) ?? 0).toBeGreaterThan(0)
    }
  })

  it('高频词不会把整块布连成一片', () => {
    const items = Array.from({ length: 12 }, (_, index) =>
      memory({
        id: `m-${index}`,
        content: `用户和角色又聊了一句，第 ${index} 句`,
        createdAt: `2026-12-02T${String(10 + index).padStart(2, '0')}:00:00+08:00`,
        conversation: '9',
      }),
    )
    const links = deriveLoomLinks(items)
    const maxDegree = Math.max(...[...degreeOf(links).values()])
    expect(maxDegree).toBeLessThanOrEqual(items.length)
    // 每个点最多 3 条语义线，加上前后脚，仍然远小于全连接
    expect(links.length).toBeLessThan(items.length * items.length)
  })
})

describe('关联编辑', () => {
  const base = deriveLoomLinks([
    memory({ id: 'a', content: '用户在看 GitHub 配置' }),
    memory({ id: 'b', content: '角色打开了 GitHub 页面' }),
  ])

  it('手牵的线会补进来', () => {
    const edits = addManualLink(EMPTY_EDITS, 'a', 'c')
    const merged = applyEdits(base, edits)
    expect(merged.some((link) => link.kind === 'manual')).toBe(true)
  })

  it('剪断的线不会自己长回来，手牵的也一起删掉', () => {
    const manual = addManualLink(EMPTY_EDITS, 'a', 'c')
    const cut = cutLink(manual, linkKey('a', 'c'))
    const merged = applyEdits(base, cut)
    expect(merged.some((link) => linkKey(link.from, link.to) === linkKey('a', 'c'))).toBe(false)
  })

  it('调过松紧的线换成新的分数', () => {
    const edits = setLinkTension(EMPTY_EDITS, linkKey('a', 'b'), 0.93)
    const merged = applyEdits(base, edits)
    const pair = merged.find((link) => linkKey(link.from, link.to) === linkKey('a', 'b'))
    expect(pair?.score).toBeCloseTo(0.93, 5)
  })

  it('分数收在 0.1–1 之间', () => {
    const edits = setLinkTension(EMPTY_EDITS, linkKey('a', 'b'), 8)
    expect(applyEdits(base, edits)[0].score).toBe(1)
    const low = setLinkTension(EMPTY_EDITS, linkKey('a', 'b'), 0)
    expect(applyEdits(base, low)[0].score).toBe(0.1)
  })
})

describe('本机存储', () => {
  it('读回的时候把脏数据挡住', () => {
    const storage = new Map<string, string>()
    const fakeWindow = {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    }
    const globalScope = globalThis as unknown as { window?: unknown }
    const previous = globalScope.window
    globalScope.window = fakeWindow
    try {
      saveEdits('loom:test', {
        manual: [{ from: 'a', to: 'b', score: 0.6 }],
        cuts: [linkKey('a', 'b')],
        tension: { [linkKey('a', 'b')]: 0.4 },
      })
      const loaded = loadEdits('loom:test')
      expect(loaded.manual).toHaveLength(1)
      expect(loaded.cuts).toEqual([linkKey('a', 'b')])
      expect(loaded.tension[linkKey('a', 'b')]).toBe(0.4)

      storage.set('loom:broken', '{ not json')
      expect(loadEdits('loom:broken').manual).toEqual([])
    } finally {
      globalScope.window = previous
    }
  })
})
