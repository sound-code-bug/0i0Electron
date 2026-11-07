import { app, ipcMain } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 设置与记忆的本地系统文件存储（userData/app-settings.json、app-memories.json）。
 *
 * 渲染层通过 preload 暴露的 window.settingsStorage 调用；没有这组 handler 时，
 * 设置/记忆只能落在 localStorage，换设备或清缓存后就会「数据不见了」。
 */

function settingsFile(): string {
  return path.join(app.getPath('userData'), 'app-settings.json')
}

function memoriesFile(): string {
  return path.join(app.getPath('userData'), 'app-memories.json')
}

async function readJson(file: string): Promise<unknown> {
  try {
    const raw = await fs.readFile(file, 'utf8')
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

async function writeJson(
  file: string,
  value: unknown,
): Promise<{ saved: boolean; path: string }> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await fs.writeFile(temp, JSON.stringify(value ?? null, null, 2), 'utf8')
  await fs.rename(temp, file)
  return { saved: true, path: file }
}

export function registerSettingsStorageHandlers(): void {
  ipcMain.handle('settings-storage:load-settings', async () =>
    readJson(settingsFile()),
  )

  ipcMain.handle('settings-storage:save-settings', async (_event, value) =>
    writeJson(settingsFile(), value ?? {}),
  )

  ipcMain.handle('settings-storage:load-memories', async () => {
    const value = await readJson(memoriesFile())
    return Array.isArray(value) ? value : []
  })

  ipcMain.handle('settings-storage:save-memories', async (_event, value) =>
    writeJson(memoriesFile(), Array.isArray(value) ? value : []),
  )

  ipcMain.handle('settings-storage:status', async () => ({
    settingsFile: settingsFile(),
    memoriesFile: memoriesFile(),
  }))
}
