export interface TerminalInvocation {
  executable: string
  args: string[]
}

/**
 * 模型经常用 `powershell -NoProfile -Command "..."` 调用终端。
 * 这类命令不能再交给 cmd.exe 转一层，否则管道、引号和中文参数会被拆坏。
 */
export function buildTerminalInvocation(
  command: string,
  platform: NodeJS.Platform = process.platform,
): TerminalInvocation {
  if (platform !== 'win32') {
    return { executable: '/bin/sh', args: ['-lc', command] }
  }

  const match = command.match(
    /^(powershell(?:\.exe)?|pwsh(?:\.exe)?)\s+-NoProfile\s+-Command\s+(?:"([\s\S]*)"|'([\s\S]*)')$/i,
  )
  if (match) {
    const executable = match[1].toLowerCase().startsWith('pwsh')
      ? 'pwsh.exe'
      : 'powershell.exe'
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
    executable: 'cmd.exe',
    args: ['/d', '/s', '/c', `chcp 65001>nul & ${command}`],
  }
}
