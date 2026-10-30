import { describe, expect, it } from 'vitest'

import { agentSoulKey } from './agent-memory'

describe('agent soul key', () => {
  it('uses the stable agent id together with its display name', () => {
    expect(agentSoulKey(672, '大肥鱼')).toBe('672-大肥鱼')
  })

  it('falls back to the name when the agent id is unavailable', () => {
    expect(agentSoulKey(undefined, '临时角色')).toBe('临时角色')
    expect(agentSoulKey(0, '')).toBe('agent')
  })
})
