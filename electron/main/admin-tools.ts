import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * 管理员通道：用 UAC 提权执行一条命令。
 *
 * 0i0 主进程保持普通用户权限，只有模型明确需要管理员动作时才弹一次 UAC；
 * 命令输出写到临时文件再读回，避免提权窗口和主进程之间的 stdout 不可见。
 */

export interface AdminRunResult {
  ok: boolean
  exitCode?: number
  stdout?: string
  stderr?: string
  error?: string
}

function runPowerShell(script: string, timeout = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
      {
        timeout,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr ?? '').trim() || error.message
          reject(new Error(detail))
          return
        }
        resolve(String(stdout ?? '').trim())
      },
    )
  })
}

function batchEscape(value: string): string {
  return value.replace(/"/g, '""')
}

export async function runAsAdmin(
  command: string,
  cwd?: string,
): Promise<AdminRunResult> {
  if (process.platform !== 'win32') {
    return { ok: false, error: '管理员提权目前仅支持 Windows' }
  }
  const cmd = String(command ?? '').trim()
  if (!cmd) return { ok: false, error: '命令不能为空' }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-admin-'))
  const scriptPath = path.join(workDir, 'run.cmd')
  const outPath = path.join(workDir, 'stdout.log')
  const errPath = path.join(workDir, 'stderr.log')
  const codePath = path.join(workDir, 'exit.txt')
  const targetDir = cwd?.trim() || process.cwd()

  // 批处理里用 call 子过程统一重定向，避免在提权参数里拼 cmd 的引号。
  const lines = [
    '@echo off',
    `cd /d "${batchEscape(targetDir)}"`,
    `call :run > "${batchEscape(outPath)}" 2> "${batchEscape(errPath)}"`,
    'set "RC=%ERRORLEVEL%"',
    `> "${batchEscape(codePath)}" echo %RC%`,
    'exit /b 0',
    ':run',
    cmd,
    'exit /b %ERRORLEVEL%',
  ]
  await fs.writeFile(scriptPath, lines.join('\r\n'), 'utf8')

  const launcher = [
    `$p = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c "${batchEscape(scriptPath)}"' -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
    '$p.ExitCode',
  ].join('\n')

  try {
    await runPowerShell(launcher, 300_000)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const denied = /canceled|cancelled|取消|1223|操作已被用户取消/i.test(message)
    return {
      ok: false,
      error: denied
        ? '用户取消了管理员授权（UAC）'
        : `提权执行失败：${message}`,
    }
  }

  const [stdout, stderr, codeText] = await Promise.all([
    fs.readFile(outPath, 'utf8').catch(() => ''),
    fs.readFile(errPath, 'utf8').catch(() => ''),
    fs.readFile(codePath, 'utf8').catch(() => ''),
  ])
  const exitCode = Number.parseInt(String(codeText).trim(), 10)
  const hasCode = Number.isFinite(exitCode)

  return {
    ok: hasCode ? exitCode === 0 : true,
    ...(hasCode ? { exitCode } : {}),
    stdout: stdout.slice(0, 20_000),
    stderr: stderr.slice(0, 8_000),
  }
}
