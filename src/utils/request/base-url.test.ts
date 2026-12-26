import { describe, expect, it } from 'vitest'

import { isLocalApiBaseURL, isLocalHostname } from './base-url'

describe('isLocalApiBaseURL', () => {
  it('treats loopback API bases as local', () => {
    expect(isLocalApiBaseURL('http://127.0.0.1:8002/Api')).toBe(true)
    expect(isLocalApiBaseURL('http://localhost:8002/api')).toBe(true)
    expect(isLocalApiBaseURL('http://[::1]:8002/Api')).toBe(true)
  })

  it('treats online and relative bases as not provably local', () => {
    expect(isLocalApiBaseURL('https://0i0.com.cn:8099/Api')).toBe(false)
    expect(isLocalApiBaseURL('/Api')).toBe(false)
    expect(isLocalApiBaseURL('')).toBe(false)
    expect(isLocalApiBaseURL(null)).toBe(false)
    expect(isLocalApiBaseURL(undefined)).toBe(false)
  })
})

describe('isLocalHostname', () => {
  it('matches loopback hostnames case-insensitively', () => {
    expect(isLocalHostname('LOCALHOST')).toBe(true)
    expect(isLocalHostname('127.0.0.1')).toBe(true)
    expect(isLocalHostname('0i0.com.cn')).toBe(false)
    expect(isLocalHostname('')).toBe(false)
  })
})
