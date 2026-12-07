import { describe, expect, it } from 'vitest'

import { reviewTerminalCommand } from './terminal-command-review'

describe('reviewTerminalCommand', () => {
  it('allows terminal reads of user content without approval', () => {
    expect(reviewTerminalCommand('dir C:\\Users\\me\\Documents').safe).toBe(true)
    expect(reviewTerminalCommand('type C:\\Users\\me\\note.txt').safe).toBe(true)
    expect(
      reviewTerminalCommand(
        'powershell -NoProfile -Command "Get-Content C:\\Users\\me\\note.txt"',
      ).safe,
    ).toBe(true)
    expect(
      reviewTerminalCommand(
        'powershell -NoProfile -Command "Get-ChildItem C:\\Users\\me | Select-String report"',
      ).safe,
    ).toBe(true)
  })

  it('still routes writes and scripts to approval', () => {
    expect(reviewTerminalCommand('echo hello > C:\\Users\\me\\note.txt').safe).toBe(
      false,
    )
    expect(
      reviewTerminalCommand(
        'powershell -NoProfile -Command "Set-Content C:\\Users\\me\\note.txt hello"',
      ).safe,
    ).toBe(false)
    expect(reviewTerminalCommand('del C:\\Users\\me\\note.txt').safe).toBe(false)
    expect(reviewTerminalCommand('python script.py').safe).toBe(false)
  })
})
