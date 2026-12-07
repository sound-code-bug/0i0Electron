/**
 * 自建模型 Key 的本机加密存储（主进程）。
 *
 * 用户 Key 不进服务器：只在这台机器上用 Electron safeStorage 加密后落盘
 * （Windows 走 DPAPI，绑定当前系统用户）。渲染进程只能拿到「有没有」和「前 3 后 4 位」，
 * 真正发请求时由主进程把明文拼进去。
 *
 * 落盘位置：userData/user-model-keys.enc
 */
import { app, ipcMain, safeStorage } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'

interface KeyEntry {
  /** providerId（服务端供应商 id）→ Key 数组 */
  [providerId: string]: string[]
}

function keysFile(): string {
  return path.join(app.getPath('userData'), 'user-model-keys.enc')
}

async function readAll(): Promise<KeyEntry> {
  try {
    const raw = await fs.readFile(keysFile())
    if (!raw.length) return {}
    if (!safeStorage.isEncryptionAvailable()) return {}
    const json = safeStorage.decryptString(raw)
    const parsed = JSON.parse(json) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as KeyEntry) : {}
  } catch {
    return {}
  }
}

async function writeAll(entry: KeyEntry): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('系统加密不可用，无法安全保存 Key')
  }
  const payload = safeStorage.encryptString(JSON.stringify(entry))
  await fs.mkdir(path.dirname(keysFile()), { recursive: true })
  await fs.writeFile(keysFile(), payload)
}

function mask(key: string): string {
  if (key.length <= 8) return '****'
  return `${key.slice(0, 3)}…${key.slice(-4)}`
}

export function registerModelKeyHandlers(): void {
  /** 取某个供应商在本机的 Key（发 chat 请求时才用） */
  ipcMain.handle('model-keys:get', async (_event, providerId: unknown) => {
    const all = await readAll()
    const found = all[String(providerId ?? '')] ?? []
    // 临时诊断：记录渲染层到底按哪个 id 来取 Key、取到几个
    try {
      await fs.appendFile(
        path.join(app.getPath('userData'), 'model-keys.debug.log'),
        `${new Date().toISOString()} get id=${String(providerId)} found=${found.length}\n`,
      )
    } catch {
      /* 诊断日志失败不影响主流程 */
    }
    return found
  })

  /** 保存（覆盖）某个供应商的 Key 列表 */
  ipcMain.handle('model-keys:set', async (_event, providerId: unknown, keys: unknown) => {
    const id = String(providerId ?? '')
    if (id === '') return { saved: false, error: '缺少供应商 id' }

    const list = Array.isArray(keys)
      ? keys.map((item) => String(item ?? '').trim()).filter(Boolean)
      : []

    const all = await readAll()
    if (list.length === 0) delete all[id]
    else all[id] = list
    await writeAll(all)

    // 临时诊断：记录 Key 是按哪个 id 存进去的
    try {
      await fs.appendFile(
        path.join(app.getPath('userData'), 'model-keys.debug.log'),
        `${new Date().toISOString()} set id=${id} count=${list.length}\n`,
      )
    } catch {
      /* 诊断日志失败不影响主流程 */
    }

    return { saved: true, count: list.length, preview: list[0] ? mask(list[0]) : '' }
  })

  /** 只给摘要：哪些供应商在本机填过 Key */
  ipcMain.handle('model-keys:status', async () => {
    const all = await readAll()
    const result: Record<string, { count: number; preview: string }> = {}
    for (const [id, keys] of Object.entries(all)) {
      result[id] = { count: keys.length, preview: keys[0] ? mask(keys[0]) : '' }
    }
    return result
  })

  ipcMain.handle('model-keys:remove', async (_event, providerId: unknown) => {
    const all = await readAll()
    delete all[String(providerId ?? '')]
    await writeAll(all)
    return { removed: true }
  })
}
