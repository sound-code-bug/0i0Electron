import { describe, expect, it, vi } from 'vitest'

vi.mock('@/services/desktop-tools', () => ({
  getDesktopToolDefs: () => [
    { function: { name: 'desktop_read_file' } },
    { function: { name: 'desktop_write_file' } },
  ],
}))

vi.mock('@/services/terminal-tools', () => ({
  getTerminalToolDefs: () => [
    { function: { name: 'terminal_exec' } },
  ],
}))

import { getDialogueToolDefs } from './dialogue-toolset'
import { setAgentSystemPermission } from './system-permissions'

describe('dialogue toolset', () => {
  it('always includes tools needed by self-created skills', () => {
    const names = getDialogueToolDefs().map((tool) => {
      const definition = tool as {
        function?: { name?: string }
      }
      return definition.function?.name
    })

    expect(names).toEqual(expect.arrayContaining([
      'create_client_skill',
      'terminal_exec',
      'desktop_read_file',
      'desktop_write_file',
      'ask_user_choice',
    ]))
  })

  it('removes tools that are disabled for the current agent', () => {
    setAgentSystemPermission(93001, 'terminal', false)
    setAgentSystemPermission(93001, 'filesystem_write', false)
    const names = getDialogueToolDefs(93001).map((tool) => {
      const definition = tool as {
        function?: { name?: string }
      }
      return definition.function?.name
    })

    expect(names).not.toContain('terminal_exec')
    expect(names).not.toContain('desktop_write_file')
    expect(names).toContain('desktop_read_file')
  })
})
