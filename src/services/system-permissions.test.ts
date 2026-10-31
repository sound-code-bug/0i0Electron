import { describe, expect, it } from 'vitest'

import {
  getAgentSystemPermissions,
  permissionForTool,
  setAgentSystemPermission,
} from './system-permissions'

describe('agent system permissions', () => {
  it('maps local tools to explicit permission groups', () => {
    expect(permissionForTool('terminal_exec')).toBe('terminal')
    expect(permissionForTool('desktop_write_file')).toBe('filesystem_write')
    expect(permissionForTool('browser_click')).toBe('browser')
    expect(permissionForTool('camera_look')).toBe('camera')
    expect(permissionForTool('save_agent_learning')).toBe('memory_write')
    expect(permissionForTool('send_proactive_message')).toBe('proactive')
  })

  it('stores permissions per agent and switches them off independently', () => {
    expect(getAgentSystemPermissions(91011).terminal).toBe(true)
    setAgentSystemPermission(91011, 'terminal', false)

    expect(getAgentSystemPermissions(91011).terminal).toBe(false)
    expect(getAgentSystemPermissions(91012).terminal).toBe(true)
  })
})
