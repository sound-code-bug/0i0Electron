import { afterEach, describe, expect, it, vi } from 'vitest'

import { TERMINAL_TOOLS, getTerminalToolDefs } from './terminal-tools'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('terminal tool definitions', () => {
  it('exposes a function-calling schema for command execution', () => {
    expect(TERMINAL_TOOLS).toHaveLength(1)
    expect(TERMINAL_TOOLS[0].function).toMatchObject({
      name: 'terminal_exec',
      parameters: {
        type: 'object',
        required: ['command'],
      },
    })
  })

  it('only injects the tool when the Electron bridge is available', () => {
    expect(getTerminalToolDefs()).toEqual([])

    vi.stubGlobal('window', {
      terminalTools: { tool: vi.fn() },
    })
    expect(getTerminalToolDefs()).toEqual(TERMINAL_TOOLS)
  })
})
