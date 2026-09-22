import { afterEach, describe, expect, it } from 'vitest'
import {
  acquireBrowserAgentLease,
  finishBrowserAgentLease,
  getBrowserControlSnapshot,
  isBrowserAgentLeaseCurrent,
  releaseBrowserToAgent,
  resetBrowserControl,
  takeOverBrowser,
} from './browser-control'

afterEach(() => {
  resetBrowserControl('test cleanup')
})

describe('browser control lease', () => {
  it('automatically gives an idle browser to the agent', () => {
    const lease = acquireBrowserAgentLease('open webpage')

    expect(lease.ok).toBe(true)
    expect(getBrowserControlSnapshot().controller).toBe('agent')
  })

  it('invalidates an active agent lease when the user takes over', () => {
    const lease = acquireBrowserAgentLease('click')
    expect(lease.ok).toBe(true)
    if (!lease.ok) return

    takeOverBrowser('user takeover')

    expect(isBrowserAgentLeaseCurrent(lease.generation)).toBe(false)
    expect(acquireBrowserAgentLease('type')).toMatchObject({
      ok: false,
      error: { code: 'BROWSER_USER_CONTROL' },
    })
  })

  it('allows agent work again after control is handed back', () => {
    takeOverBrowser('user takeover')
    releaseBrowserToAgent('hand back')

    const lease = acquireBrowserAgentLease('snapshot')
    expect(lease.ok).toBe(true)
    if (lease.ok) finishBrowserAgentLease(lease.generation)
  })

  it('only allows one browser action at a time', () => {
    const first = acquireBrowserAgentLease('click')
    expect(first.ok).toBe(true)

    expect(acquireBrowserAgentLease('type')).toMatchObject({
      ok: false,
      error: { code: 'BROWSER_AGENT_BUSY' },
    })

    if (first.ok) finishBrowserAgentLease(first.generation)
    expect(acquireBrowserAgentLease('type').ok).toBe(true)
  })
})
