/**
 * 登录令牌的本机加密存储（主进程）。
 *
 * access / refresh token 不再明文落 localStorage：只在这台机器上用 Electron
 * safeStorage 加密后落盘（Windows 走 DPAPI，绑定当前系统用户），与 BYOK Key
 * （model-keys.ts）同一套机制。渲染进程启动时经 IPC 把令牌加载进内存缓存，
 * 请求拦截器同步读内存；令牌变更时经 IPC 回写主进程。
 *
 * 落盘位置：userData/auth-tokens.enc
 */
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'

export interface AuthTokenSession {
  accessToken: string | null
  refreshToken: string | null
  /** access token 到期时间（毫秒时间戳），未知为 null */
  expiresAt: number | null
}

const EMPTY: AuthTokenSession = {
  accessToken: null,
  refreshToken: null,
  expiresAt: null,
}

function tokensFile(): string {
  return path.join(app.getPath('userData'), 'auth-tokens.enc')
}

function normalize(value: unknown): AuthTokenSession {
  if (!value || typeof value !== 'object') return { ...EMPTY }
  const raw = value as Record<string, unknown>
  const text = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v : null
  const expiresAt = Number(raw.expiresAt)
  return {
    accessToken: text(raw.accessToken),
    refreshToken: text(raw.refreshToken),
    expiresAt: Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : null,
  }
}

async function readAll(): Promise<AuthTokenSession> {
  try {
    const raw = await fs.readFile(tokensFile())
    if (!raw.length) return { ...EMPTY }
    if (!safeStorage.isEncryptionAvailable()) return { ...EMPTY }
    return normalize(JSON.parse(safeStorage.decryptString(raw)) as unknown)
  } catch {
    return { ...EMPTY }
  }
}

async function writeAll(session: AuthTokenSession): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    // 绝不降级为明文落盘：宁可让渲染层只保留内存会话。
    throw new Error('系统加密不可用，无法安全保存登录令牌')
  }
  const payload = safeStorage.encryptString(JSON.stringify(session))
  const file = tokensFile()
  await fs.mkdir(path.dirname(file), { recursive: true })
  // 先写临时文件再 rename，避免进程中途退出留下截断的密文。
  const tmp = `${file}.tmp`
  await fs.writeFile(tmp, payload, { mode: 0o600 })
  await fs.rename(tmp, file)
}

/**
 * 串行化所有读写：渲染层可能在同一 tick 内分多次 partial set
 * （access / refresh / expiresAt），并发 read-modify-write 会互相覆盖。
 */
let queue: Promise<unknown> = Promise.resolve()
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

/** 通知其它窗口令牌已变更（不带明文，接收方自行经 IPC 重新加载）。 */
function broadcastChanged(senderId: number): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.webContents.id === senderId || win.isDestroyed()) continue
    win.webContents.send('auth-tokens:changed')
  }
}

export function registerAuthTokenHandlers(): void {
  ipcMain.handle('auth-tokens:get', () => enqueue(readAll))

  /** partial 更新：只覆盖传入的字段，传 null 表示清除该字段。 */
  ipcMain.handle('auth-tokens:set', (event, partial: unknown) =>
    enqueue(async () => {
      const current = await readAll()
      const patch =
        partial && typeof partial === 'object'
          ? (partial as Record<string, unknown>)
          : {}
      const next = normalize({
        accessToken:
          'accessToken' in patch ? patch.accessToken : current.accessToken,
        refreshToken:
          'refreshToken' in patch ? patch.refreshToken : current.refreshToken,
        expiresAt: 'expiresAt' in patch ? patch.expiresAt : current.expiresAt,
      })
      await writeAll(next)
      broadcastChanged(event.sender.id)
      return { saved: true }
    }),
  )

  ipcMain.handle('auth-tokens:clear', (event) =>
    enqueue(async () => {
      try {
        await fs.rm(tokensFile(), { force: true })
      } catch {
        /* 文件不存在或删除失败都不阻断登出流程 */
      }
      broadcastChanged(event.sender.id)
      return { cleared: true }
    }),
  )
}
