import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const values = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, String(value)),
  removeItem: (key: string) => values.delete(key),
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() {
    return values.size
  },
}

const eventTarget = new EventTarget()

beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: localStorageMock,
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: Object.assign(eventTarget, {
      localStorage: localStorageMock,
      location: { protocol: 'http:', href: 'http://localhost/' },
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'window')
  Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('client auth session storage', () => {
  it('stores access, refresh and expiry together and emits refreshed token', async () => {
    const api = await import('./index')
    const refreshed = new Promise<CustomEvent<{ token: string }>>((resolve) => {
      window.addEventListener(
        '0i0:auth-token-refreshed',
        (event) => resolve(event as CustomEvent<{ token: string }>),
        { once: true },
      )
    })

    api.setClientAuthSession({
      token: 'access-1',
      refresh_token: 'refresh-1',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    })

    expect(api.getClientToken()).toBe('access-1')
    expect(api.getClientRefreshToken()).toBe('refresh-1')
    expect(api.getClientTokenExpiresAt()).toBeGreaterThan(Date.now())
    expect((await refreshed).detail.token).toBe('access-1')

    api.clearClientAuthSession()
    expect(api.getClientToken()).toBeNull()
    expect(api.getClientRefreshToken()).toBeNull()
    expect(api.getClientTokenExpiresAt()).toBeNull()
  })

  it('refreshes and replays SSE fetch requests after a 401', async () => {
    const api = await import('./index')
    const requestApi = await import('@/utils/request')
    const originalFetch = globalThis.fetch
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
    globalThis.fetch = fetchMock
    requestApi.http.defaults.adapter = async (config) => ({
      data: {
        status: 200,
        info: 'token 刷新成功',
        data: {
          token: 'access-2',
          refresh_token: 'refresh-2',
          expires_in: 3600,
        },
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    })
    api.setClientAuthSession({
      token: 'access-1',
      refresh_token: 'refresh-1',
      expires_in: 3600,
    })

    const response = await api.clientFetch('http://localhost/stream')

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(api.getClientToken()).toBe('access-2')
    expect(api.getClientRefreshToken()).toBe('refresh-2')

    api.clearClientAuthSession()
    globalThis.fetch = originalFetch
  })
})
