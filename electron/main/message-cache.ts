import { app, ipcMain, safeStorage } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 对话消息本地缓存。
 *
 * - 每个会话一个文件：<userData>/message-cache/<sha256(uuid)>.bin
 * - 内容用 Electron safeStorage 加密（Windows 走 DPAPI，绑定当前系统用户），
 *   不落明文；系统不支持加密时直接跳过缓存，不降级成明文。
 * - 缓存只是加速首屏，过期或缺失时仍会回到接口拉取。
 */

const CACHE_DIR_NAME = 'message-cache'

function cacheDir(): string {
  return path.join(app.getPath('userData'), CACHE_DIR_NAME)
}

function cacheFile(uuid: string): string {
  const name = crypto.createHash('sha256').update(uuid).digest('hex')
  return path.join(cacheDir(), `${name}.bin`)
}

export function registerMessageCacheHandlers(): void {
  ipcMain.handle('message-cache:load', async (_event, uuid: unknown) => {
    const id = String(uuid ?? '').trim()
    if (!id) return { ok: false, error: '缺少会话 ID' }
    if (!safeStorage.isEncryptionAvailable()) {
      return { ok: false, error: '当前系统不支持本地加密存储' }
    }
    try {
      const encrypted = await fs.readFile(cacheFile(id))
      const json = safeStorage.decryptString(encrypted)
      return { ok: true, data: JSON.parse(json) }
    } catch (error: any) {
      if (error?.code === 'ENOENT') return { ok: true, data: null }
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })

  ipcMain.handle(
    'message-cache:save',
    async (
      _event,
      payload: {
        uuid?: string
        messages?: unknown[]
        fetchedAt?: number
        hasMore?: boolean
        nextBeforeId?: number | null
      } = {},
    ) => {
      const id = String(payload.uuid ?? '').trim()
      if (!id) return { ok: false, error: '缺少会话 ID' }
      if (!Array.isArray(payload.messages)) {
        return { ok: false, error: '消息格式无效' }
      }
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: '当前系统不支持本地加密存储' }
      }
      try {
        await fs.mkdir(cacheDir(), { recursive: true })
        const encrypted = safeStorage.encryptString(
          JSON.stringify({
            messages: payload.messages,
            fetchedAt: Number(payload.fetchedAt) || Date.now(),
            hasMore: Boolean(payload.hasMore),
            nextBeforeId:
              typeof payload.nextBeforeId === 'number'
                ? payload.nextBeforeId
                : null,
          }),
        )
        await fs.writeFile(cacheFile(id), encrypted)
        return { ok: true }
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    },
  )

  /** 删除单个会话缓存；不传 uuid 时清空全部 */
  ipcMain.handle('message-cache:clear', async (_event, uuid?: unknown) => {
    const id = String(uuid ?? '').trim()
    try {
      if (id) {
        await fs.rm(cacheFile(id), { force: true })
      } else {
        await fs.rm(cacheDir(), { recursive: true, force: true })
      }
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })
}
