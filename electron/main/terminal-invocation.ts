import { existsSync } from 'node:fs'
import path from 'node:path'

export interface TerminalInvocation {
  executable: string
  args: string[]
  windowsVerbatimArguments?: boolean
}

interface TerminalInvocationOptions {
  env?: NodeJS.ProcessEnv
  fileExists?: (filePath: string) => boolean
}

function systemRoot(env: NodeJS.ProcessEnv): string {
  return env.SystemRoot || env.WINDIR || 'C:\\Windows'
}

function firstExisting(
  preferred: string,
  fallbacks: string[],
  fileExists: (filePath: string) => boolean,
): string {
  return [preferred, ...fallbacks]
    .map((item) => item.trim())
    .find((item) => item && fileExists(item)) || preferred.trim()
}

/**
 * 模型经常用 `powershell -NoProfile -Command "..."` 调用终端。
 * 这类命令不能再交给 cmd.exe 转一层，否则管道、引号和中文参数会被拆坏。
 */
export function buildTerminalInvocation(
  command: string,
  platform: NodeJS.Platform = process.platform,
  options: TerminalInvocationOptions = {},
): TerminalInvocation {
  if (platform !== 'win32') {
    return { executable: '/bin/sh', args: ['-lc', command] }
  }

  const env = options.env ?? process.env
  const fileExists = options.fileExists ?? existsSync
  const root = systemRoot(env)
  const cmdExecutable = firstExisting(
    String(env.ComSpec ?? ''),
    [
      path.win32.join(root, 'System32', 'cmd.exe'),
      path.win32.join(root, 'SysWOW64', 'cmd.exe'),
    ],
    fileExists,
  ) || 'cmd.exe'
  const match = command.match(
    /^(powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+-NoProfile\s+-Command\s+(?:"([\s\S]*)"|'([\s\S]*)')$/i,
  )
  if (match) {
    const executable = match[1].toLowerCase().startsWith('pwsh')
      ? 'pwsh.exe'
      : firstExisting(
          '',
          [
            path.win32.join(
              root,
              'System32',
              'WindowsPowerShell',
              'v1.0',
              'powershell.exe',
            ),
            'powershell.exe',
          ],
          fileExists,
        ) || 'powershell.exe'
    return {
      executable,
      args: [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ` +
          `$OutputEncoding = [System.Text.Encoding]::UTF8; ` +
          (match[2] ?? match[3] ?? ''),
      ],
    }
  }

  return {
    executable: cmdExecutable,
    // cmd.exe applies its own quote stripping after Node has already quoted
    // arguments. Keep the complete /c payload verbatim and wrap it once so
    // internal quotes such as /FI "IMAGENAME eq chrome.exe" survive.
    args: ['/d', '/s', '/c', `"chcp 65001>nul & ${command}"`],
    windowsVerbatimArguments: true,
  }
}

/** 补齐 GUI 启动环境可能缺失的 Windows 系统命令目录。 */
export function buildTerminalEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  if (process.platform !== 'win32') {
    return { ...env, PYTHONIOENCODING: 'utf-8' }
  }
  const root = systemRoot(env)
  const required = [
    path.win32.join(root, 'System32'),
    root,
    path.win32.join(root, 'System32', 'Wbem'),
    path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0'),
  ]
  const current = String(env.PATH ?? env.Path ?? '')
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
  const pathValue = [...new Set([...required, ...current])].join(';')
  return {
    ...env,
    ComSpec:
      env.ComSpec ||
      path.win32.join(root, 'System32', 'cmd.exe'),
    SystemRoot: root,
    WINDIR: root,
    PATH: pathValue,
    Path: pathValue,
    PATHEXT: env.PATHEXT || '.COM;.EXE;.BAT;.CMD',
    PYTHONIOENCODING: 'utf-8',
  }
}
