import { spawn } from 'node:child_process'
import path from 'node:path'

import { resolveSkillFile } from './skill-storage'
import {
  buildInjectionEnv,
  resolveInjections,
  type HostCapability,
  type RejectedInjection,
  type SkillInjection,
} from './skill-injections'

export type SkillRuntime = 'node' | 'python' | 'powershell' | 'shell'

export interface SkillRunRequest {
  /** 技能目录（脚本只能在这里面） */
  skillDir: string
  /** 入口脚本相对路径 */
  entrypoint: string
  runtime: SkillRuntime
  /** 技能声明的注入项 */
  injections?: SkillInjection[]
  /** 宿主当前可提供的能力 */
  capabilities: HostCapability[]
  args?: string[]
  timeoutMs?: number
  /** 传给脚本的额外环境变量（如工作目录） */
  extraEnv?: Record<string, string>
}

export interface SkillRunResult {
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
  /** 被拒绝的注入项，调用方应展示给用户 */
  rejected: RejectedInjection[]
  durationMs: number
  error?: string
}

const RUNTIME_COMMAND: Record<SkillRuntime, string> = {
  node: process.platform === 'win32' ? 'node.exe' : 'node',
  python: process.platform === 'win32' ? 'python.exe' : 'python3',
  powershell: process.platform === 'win32' ? 'powershell.exe' : 'pwsh',
  shell: process.platform === 'win32' ? 'cmd.exe' : 'sh',
}

const DEFAULT_TIMEOUT_MS = 60_000
const MAX_OUTPUT = 64 * 1024

function collect(stream: NodeJS.ReadableStream | null, sink: string[]): void {
  if (!stream) return
  stream.on('data', (chunk: Buffer) => {
    if (sink.join('').length > MAX_OUTPUT) return
    sink.push(chunk.toString('utf8'))
  })
}

/**
 * 执行技能入口脚本，并把声明的接口注入进去。
 *
 * 安全边界：
 * - 脚本路径必须落在 skillDir 内（复用 resolveSkillFile 的穿越防护）
 * - 注入项逐条校验，未通过的不注入，只在 rejected 里回报
 * - 超时强制结束进程
 */
export async function runSkillScript(
  request: SkillRunRequest,
): Promise<SkillRunResult> {
  const startedAt = Date.now()
  const timeoutMs = Math.max(1_000, request.timeoutMs ?? DEFAULT_TIMEOUT_MS)

  let scriptPath: string
  try {
    scriptPath = resolveSkillFile(request.skillDir, request.entrypoint)
  } catch (error) {
    return {
      ok: false,
      code: null,
      stdout: '',
      stderr: '',
      rejected: [],
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  const injection = resolveInjections(request.injections, request.capabilities)
  const command = RUNTIME_COMMAND[request.runtime]
  if (!command) {
    return {
      ok: false,
      code: null,
      stdout: '',
      stderr: '',
      rejected: injection.rejected,
      durationMs: Date.now() - startedAt,
      error: `不支持的运行时：${String(request.runtime)}`,
    }
  }

  const args =
    request.runtime === 'shell' && process.platform === 'win32'
      ? ['/d', '/s', '/c', scriptPath, ...(request.args ?? [])]
      : request.runtime === 'powershell'
        ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...(request.args ?? [])]
        : [scriptPath, ...(request.args ?? [])]

  const env = {
    ...process.env,
    ...buildInjectionEnv(injection),
    SKILL_DIR: path.resolve(request.skillDir),
    ...(request.extraEnv ?? {}),
  }

  return new Promise<SkillRunResult>((resolve) => {
    const stdout: string[] = []
    const stderr: string[] = []

    const child = spawn(command, args, {
      cwd: path.resolve(request.skillDir),
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    let settled = false
    let timedOut = false
    const finish = (result: Partial<SkillRunResult>) => {
      if (settled) return
      settled = true
      resolve({
        ok: result.ok ?? false,
        code: result.code ?? null,
        stdout: stdout.join('').slice(0, MAX_OUTPUT),
        stderr: stderr.join('').slice(0, MAX_OUTPUT),
        rejected: injection.rejected,
        durationMs: Date.now() - startedAt,
        ...(result.error ? { error: result.error } : {}),
      })
    }

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
      // 不在这里 resolve：等 close 事件，确保进程真的退出（Windows 上目录还被占用）
    }, timeoutMs)

    collect(child.stdout, stdout)
    collect(child.stderr, stderr)

    child.on('error', (error) => {
      clearTimeout(timer)
      finish({ ok: false, error: error.message })
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      finish({
        ok: timedOut ? false : code === 0,
        code,
        ...(timedOut
          ? { error: `脚本执行超过 ${timeoutMs}ms，已终止` }
          : {}),
      })
    })
  })
}
