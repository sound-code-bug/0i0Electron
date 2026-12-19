import { afterEach, describe, expect, it, vi } from 'vitest'

import { ErrorKind } from './error'
import { createResponseRejectedInterceptor } from './interceptors'
import {
  clearToken,
  getToken,
  http,
  request,
  setToken,
  setTokenFreshnessHandler,
  setTokenRefreshHandler,
} from './index'

describe('401 token refresh', () => {
  afterEach(() => {
    clearToken()
    setTokenRefreshHandler(null)
    setTokenFreshnessHandler(null)
  })

  it('refreshes once and replays the original request with the new token', async () => {
    setToken('old-token')
    const refreshToken = vi.fn(async () => 'new-token')
    const retry = vi.fn(async () => 'replayed')
    const onUnauthorized = vi.fn()
    const interceptor = createResponseRejectedInterceptor({
      onUnauthorized,
      notify: vi.fn(),
      retry,
      refreshToken,
    })

    const result = await interceptor({
      isAxiosError: true,
      message: '401',
      code: ErrorKind.Unauthorized,
      config: {
        url: '/client/users/info',
        method: 'get',
        skipAuth: false,
        _authToken: 'old-token',
      },
      response: {
        status: 401,
        data: { status: 401, info: 'token expired', data: [] },
      },
    })

    expect(result).toBe('replayed')
    expect(refreshToken).toHaveBeenCalledTimes(1)
    expect(retry).toHaveBeenCalledWith(
      expect.objectContaining({
        _authRetry: true,
        _authToken: 'new-token',
      }),
    )
    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('only enters the logout flow when refresh has no result', async () => {
    setToken('expired-token')
    const retry = vi.fn()
    const onUnauthorized = vi.fn()
    const interceptor = createResponseRejectedInterceptor({
      onUnauthorized,
      notify: vi.fn(),
      retry,
      refreshToken: vi.fn(async () => null),
    })

    await expect(
      interceptor({
        isAxiosError: true,
        message: '401',
        code: ErrorKind.Unauthorized,
        config: {
          url: '/client/users/info',
          method: 'get',
          skipAuth: false,
          _authToken: 'expired-token',
        },
        response: {
          status: 401,
          data: { status: 401, info: 'token expired', data: [] },
        },
      }),
    ).rejects.toMatchObject({ kind: ErrorKind.Unauthorized })

    expect(retry).not.toHaveBeenCalled()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('preserves the session when refresh fails for a retryable reason', async () => {
    setToken('expired-token')
    const onUnauthorized = vi.fn()
    const interceptor = createResponseRejectedInterceptor({
      onUnauthorized,
      notify: vi.fn(),
      retry: vi.fn(),
      refreshToken: vi.fn(async () => null),
      preserveSessionOnRefreshFailure: () => true,
    })

    await expect(
      interceptor({
        isAxiosError: true,
        message: '401',
        code: ErrorKind.Unauthorized,
        config: {
          url: '/client/users/info',
          method: 'get',
          skipAuth: false,
          _authToken: 'expired-token',
        },
        response: {
          status: 401,
          data: { status: 401, info: 'token expired', data: [] },
        },
      }),
    ).rejects.toMatchObject({ kind: ErrorKind.Unauthorized })

    expect(onUnauthorized).not.toHaveBeenCalled()
    expect(getToken()).toBe('expired-token')
  })

  it('checks token freshness before sending a normal request', async () => {
    setToken('access-token')
    const freshness = vi.fn(async () => undefined)
    setTokenFreshnessHandler(freshness)
    http.defaults.adapter = async (config) => ({
      data: { ok: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    })

    await expect(
      request({ url: '/client/users/info', method: 'get', skipAuth: false }),
    ).resolves.toEqual({ ok: true })
    expect(freshness).toHaveBeenCalledTimes(1)
  })
})
