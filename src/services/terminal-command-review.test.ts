import { describe, expect, it } from 'vitest'

import { reviewTerminalCommand } from './terminal-command-review'

describe('terminal command self-review', () => {
  it('automatically allows the read-only device query from the approval screenshot', () => {
    expect(
      reviewTerminalCommand(
        `powershell -NoProfile -Command "Get-PnpDevice | Where-Object { $_.Class -eq 'Camera' -or $_.Class -eq 'Image' } | Select-Object FriendlyName, Status, Class | Format-Table -AutoSize"`,
      ),
    ).toMatchObject({ safe: true })
  })

  it('allows common read-only diagnostics and version checks', () => {
    expect(reviewTerminalCommand('Get-Process | Select-Object Name, Id')).toMatchObject({
      safe: true,
    })
    expect(reviewTerminalCommand('git status --short')).toMatchObject({
      safe: true,
    })
    expect(reviewTerminalCommand('node --version')).toMatchObject({
      safe: true,
    })
  })

  it('still requires review for writes, installs and arbitrary scripts', () => {
    expect(reviewTerminalCommand('Remove-Item important.txt')).toMatchObject({
      safe: false,
    })
    expect(reviewTerminalCommand('npm install')).toMatchObject({ safe: false })
    expect(reviewTerminalCommand('node -e "console.log(1)"')).toMatchObject({
      safe: false,
    })
    expect(
      reviewTerminalCommand('Get-Process | ForEach-Object { $_.Kill() }'),
    ).toMatchObject({ safe: false })
    expect(
      reviewTerminalCommand(
        'powershell -NoProfile -Command "Get-Process; Remove-Item test.txt"',
      ),
    ).toMatchObject({ safe: false })
  })
})
