import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

import {
  buildTerminalEnvironment,
  buildTerminalInvocation,
} from './terminal-invocation'

const WINDOWS_ENV = {
  SystemRoot: 'C:\\Windows',
  ComSpec: 'C:\\Windows\\System32\\cmd.exe',
  PATH: 'C:\\Tools',
}

describe('terminal invocation', () => {
  it('passes PowerShell pipelines directly without cmd.exe quote stripping', () => {
    const invocation = buildTerminalInvocation(
      `powershell -NoProfile -Command "Get-PnpDevice | Where-Object { $_.Status -eq 'OK' } | Format-Table"`,
      'win32',
      { env: WINDOWS_ENV, fileExists: () => true },
    )

    expect(invocation).toEqual({
      executable:
        'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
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
    expect(
      buildTerminalInvocation('where python', 'win32', {
        env: WINDOWS_ENV,
        fileExists: () => true,
      }),
    ).toEqual({
      executable: 'C:\\Windows\\System32\\cmd.exe',
      args: [
        '/d',
        '/s',
        '/c',
        '"chcp 65001>nul & where python"',
      ],
      windowsVerbatimArguments: true,
    })
  })

  it.runIf(process.platform === 'win32')(
    'preserves nested quotes through cmd.exe',
    async () => {
      const invocation = buildTerminalInvocation(
        'tasklist /FI "IMAGENAME eq cmd.exe"',
        'win32',
      )
      const { stdout } = await promisify(execFile)(
        invocation.executable,
        invocation.args,
        {
          windowsHide: true,
          windowsVerbatimArguments:
            invocation.windowsVerbatimArguments,
        },
      )

      expect(stdout.toLowerCase()).toContain('cmd.exe')
    },
  )

  it('falls back to absolute System32 cmd.exe when PATH and ComSpec are missing', () => {
    const invocation = buildTerminalInvocation('where python', 'win32', {
      env: { SystemRoot: 'D:\\Windows' },
      fileExists: (filePath) =>
        filePath === 'D:\\Windows\\System32\\cmd.exe',
    })

    expect(invocation.executable).toBe('D:\\Windows\\System32\\cmd.exe')
  })

  it('restores Windows system directories in the child process PATH', () => {
    const env = buildTerminalEnvironment({
      SystemRoot: 'C:\\Windows',
      PATH: 'C:\\Tools',
    })

    expect(env.ComSpec).toBe('C:\\Windows\\System32\\cmd.exe')
    expect(env.PATH).toContain('C:\\Windows\\System32;')
    expect(env.PATH).toContain('C:\\Windows\\System32\\WindowsPowerShell\\v1.0')
    expect(env.PATH).toContain('C:\\Tools')
  })
})
