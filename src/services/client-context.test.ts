import { afterEach, describe, expect, it, vi } from 'vitest'

import { getClientRuntimeContext } from './client-context'

afterEach(() => {
  vi.useRealTimers()
})

describe('client runtime context', () => {
  it('includes a per-request local time and timezone', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-30T06:35:20.000Z'))

    const context = getClientRuntimeContext()

    expect(context.local_time).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/,
    )
    expect(context.timezone).not.toBe('')
    expect(context.utc_offset_minutes).toBe(
      -new Date().getTimezoneOffset(),
    )
    expect(context.weekday).not.toBe('')
  })
})
