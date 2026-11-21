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
/** 最近会话列表缓存的保留 key（不与会话 uuid 冲突） */
const CONVERSATION_LIST_KEY = '__conversation_list__'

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
        rawMessages?: unknown[]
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
        let rawMessages = Array.isArray(payload.rawMessages)
          ? payload.rawMessages
          : null
        // 渲染层更新气泡状态时不一定重新传原始消息；保留上一版原始数据，
        // 避免一次界面保存把可用于本地分页的历史记录覆盖掉。
        if (rawMessages === null) {
          try {
            const current = JSON.parse(
              safeStorage.decryptString(
                await fs.readFile(cacheFile(id)),
              ),
            ) as { rawMessages?: unknown }
            if (Array.isArray(current.rawMessages)) {
              rawMessages = current.rawMessages
            }
          } catch {
            // 首次保存或旧缓存没有 rawMessages 时继续写入 v1 兼容结构。
          }
        }
        const encrypted = safeStorage.encryptString(
          JSON.stringify({
            messages: payload.messages,
            ...(rawMessages ? { rawMessages } : {}),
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

  /**
   * 最近会话列表缓存（与消息缓存同一套加密、同一目录）。
   *
   * 列表是「整个用户一份」，而不是按会话 uuid，因此用固定保留 key。
   * 存的是后端 Conversation[] 原始结构，首屏先渲染、接口回来再校正。
   * 登出时 `message-cache:clear`（不传 uuid）会删掉整个目录，连带清掉它。
   */
  ipcMain.handle('conversation-list:load', async () => {
    if (!safeStorage.isEncryptionAvailable()) {
      return { ok: false, error: '当前系统不支持本地加密存储' }
    }
    try {
      const encrypted = await fs.readFile(cacheFile(CONVERSATION_LIST_KEY))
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
    'conversation-list:save',
    async (
      _event,
      payload: { items?: unknown[]; fetchedAt?: number; userId?: unknown } = {},
    ) => {
      if (!Array.isArray(payload.items)) {
        return { ok: false, error: '会话列表格式无效' }
      }
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: '当前系统不支持本地加密存储' }
      }
      try {
        await fs.mkdir(cacheDir(), { recursive: true })
        const encrypted = safeStorage.encryptString(
          JSON.stringify({
            items: payload.items,
            fetchedAt: Number(payload.fetchedAt) || Date.now(),
            userId: payload.userId,
          }),
        )
        await fs.writeFile(cacheFile(CONVERSATION_LIST_KEY), encrypted)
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
