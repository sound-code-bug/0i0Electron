import { describe, expect, it } from 'vitest'

import { buildTerminalInvocation } from './terminal-invocation'

describe('terminal invocation', () => {
  it('passes PowerShell pipelines directly without cmd.exe quote stripping', () => {
    const invocation = buildTerminalInvocation(
      `powershell -NoProfile -Command "Get-PnpDevice | Where-Object { $_.Status -eq 'OK' } | Format-Table"`,
      'win32',
    )

    expect(invocation).toEqual({
      executable: 'powershell.exe',
      args: [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ` +
          `$OutputEncoding = [System.Text.Encoding]::UTF8; ` +
          `Get-PnpDevice | Where-Object { $_.Status -eq 'OK' } | Format-Table`,
      ],
    })
  })

  it('keeps ordinary Windows commands on cmd.exe', () => {
    expect(buildTerminalInvocation('where python', 'win32')).toEqual({
      executable: 'cmd.exe',
      args: ['/d', '/s', '/c', 'chcp 65001>nul & where python'],
    })
  })
})
