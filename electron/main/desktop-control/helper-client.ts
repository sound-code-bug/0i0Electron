import { existsSync } from 'node:fs'
import { spawn, type ChildProcess } from 'node:child_process'
import readline from 'node:readline'

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

interface RpcResponse {
  jsonrpc?: string
  id?: number | string | null
  result?: unknown
  error?: {
    code?: number
    message?: string
  }
}

/**
 * DesktopHelper 的 JSON-RPC 客户端。
 *
 * helper 是独立的 .NET Framework 进程；这里只负责 spawn、stdout 行协议、
 * 请求超时和退出清理。所有系统操作都在 helper 里完成。
 */
export class HelperClient {
  private child: ChildProcess | null = null
  private nextId = 1
  private pending = new Map<number, PendingRequest>()
  private closing = false

  constructor(
    private readonly helperPath: string,
    private readonly onExit?: (reason: string) => void,
    private readonly onEvent?: (
      method: string,
      params: Record<string, unknown>,
    ) => void,
  ) {}

  isRunning(): boolean {
    return this.child !== null && !this.child.killed
  }

  async start(): Promise<void> {
    if (this.child) return
    if (!existsSync(this.helperPath)) {
      throw new Error(
        `桌面 helper 不存在：${this.helperPath}。请先在 electron/main/desktop-control/helper 下运行 build.ps1`,
      )
    }

    const child = spawn(this.helperPath, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child = child

    const output = readline.createInterface({ input: child.stdout! })
    output.on('line', (line) => this.handleLine(line))

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) console.warn('[desktop-helper]', text)
    })

    child.once('exit', (code, signal) => {
      const reason = `helper exited code=${code ?? 'null'} signal=${signal ?? 'null'}`
      if (this.child === child) {
        this.child = null
        this.rejectAll(new Error(reason))
      }
      if (!this.closing) {
        this.onExit?.(reason)
      }
    })

    await new Promise<void>((resolve, reject) => {
      const onSpawn = () => {
        child.off('error', onError)
        resolve()
      }
      const onError = (error: Error) => {
        child.off('spawn', onSpawn)
        this.child = null
        reject(error)
      }
      child.once('spawn', onSpawn)
      child.once('error', onError)
    })
  }

  request<T>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 30_000,
  ): Promise<T> {
    const child = this.child
    if (!child || !child.stdin) {
      return Promise.reject(
        new Error('DESKTOP_HELPER_DOWN: 桌面 helper 未启动'),
      )
    }

    const id = this.nextId
    this.nextId += 1

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`DESKTOP_HELPER_TIMEOUT: ${method} 超过 ${timeoutMs}ms`))
      }, timeoutMs)

      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value as T)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
        timer,
      })

      try {
        child.stdin!.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`,
        )
      } catch (error) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  async dispose(): Promise<void> {
    const child = this.child
    if (!child) return
    this.closing = true
    try {
      await this.request('shutdown', {}, 1_000)
    } catch {
      // Helper may already be gone.
    }
    this.child = null
    this.rejectAll(new Error('desktop helper disposed'))
    try {
      child.kill()
    } catch {
      // Already exited.
    }
  }

  private handleLine(line: string): void {
    const text = line.trim()
    if (!text) return

    let response: RpcResponse
    try {
      response = JSON.parse(text) as RpcResponse
    } catch {
      console.warn('[desktop-helper] non-JSON stdout:', text.slice(0, 200))
      return
    }

    // 无 id 的消息是 helper 主动推送的事件（如用户点击 click.event），
    // 交给 onEvent 回调，不走 request/response 匹配。
    if (response.id === null || response.id === undefined) {
      const method = (response as RpcResponse & { method?: unknown }).method
      if (typeof method === 'string' && this.onEvent) {
        const params = (response as RpcResponse & {
          params?: Record<string, unknown>
        }).params
        this.onEvent(method, params && typeof params === 'object' ? params : {})
      }
      return
    }
    const id = Number(response.id)
    if (!Number.isFinite(id)) return

    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)

    if (response.error) {
      const error = new Error(
        response.error.message || `helper error ${response.error.code ?? ''}`,
      )
      ;(error as Error & { code?: number }).code = response.error.code
      pending.reject(error)
      return
    }

    pending.resolve(response.result)
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
  }
}
