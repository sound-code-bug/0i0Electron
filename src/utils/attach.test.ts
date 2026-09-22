import { afterEach, describe, expect, it, vi } from 'vitest'
import { attachUrl, normalizeAttachPath } from './attach'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('attach URL normalization', () => {
  it('does not add a second attach segment to stored attachment paths', () => {
    expect(normalizeAttachPath('/attach/avatar/2026/09/16/avatar.png')).toBe(
      '/attach/avatar/2026/09/16/avatar.png',
    )
    expect(normalizeAttachPath('attach/avatar/2026/09/16/avatar.png')).toBe(
      '/attach/avatar/2026/09/16/avatar.png',
    )
    expect(normalizeAttachPath('avatar/2026/09/16/avatar.png')).toBe(
      '/attach/avatar/2026/09/16/avatar.png',
    )
  })

  it('collapses duplicate attach segments from old data', () => {
    expect(normalizeAttachPath('/attach/attach/avatar/2026/09/16/avatar.png')).toBe(
      '/attach/avatar/2026/09/16/avatar.png',
    )
    expect(
      attachUrl(
        'https://0i0.com.cn/attach/attach/avatar/2026/09/16/avatar.png',
      ),
    ).toBe('https://0i0.com.cn/attach/avatar/2026/09/16/avatar.png')
  })

  it('preserves query strings and external image URLs', () => {
    expect(normalizeAttachPath('/attach/avatar.png?x=1')).toBe(
      '/attach/avatar.png?x=1',
    )
    expect(attachUrl('https://cdn.example.com/avatar.png')).toBe(
      'https://cdn.example.com/avatar.png',
    )
    expect(attachUrl('data:image/png;base64,abc')).toBe(
      'data:image/png;base64,abc',
    )
  })

  it('builds the production URL with exactly one attach segment', () => {
    vi.stubEnv('VITE_ATTACH_BASE_URL', 'https://0i0.com.cn/')

    expect(
      attachUrl(
        '/attach/avatar/2026/09/16/20260916153903_6aaa47975482c642249636.png',
      ),
    ).toBe(
      'https://0i0.com.cn/attach/avatar/2026/09/16/20260916153903_6aaa47975482c642249636.png',
    )
  })
})
