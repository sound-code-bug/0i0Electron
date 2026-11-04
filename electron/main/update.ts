import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { app, ipcMain, net, shell } from 'electron'
import {
  assertInstallerVersionMatches,
  assertNsisInstaller,
} from './update-package'

interface UpdateEndpoints {
  apiBase: string
  attachBase: string
}

interface PendingUpdate {
  createdAt: string
  fileName: string
  filePath: string
  version: string
}

interface LatestVersionPayload {
  file_name?: string
  file_size?: number
  install_url?: string
  is_force?: boolean | number
  update_log?: string
  version?: string
}

/** 检查更新失败的原因分类；渲染进程据此决定是否打扰用户。 */
type UpdateErrorCode = 'network' | 'package' | 'server'

/** update:check 的返回值：不再抛异常，避免渲染进程只能拿到笼统的 IPC 错误。 */
interface UpdateCheckResult {
  code?: UpdateErrorCode
  error?: string
  file_name?: string
  file_size?: number
  install_url?: string
  is_force?: boolean
  newVersion?: string
  update: boolean
  update_log?: string
  version: string
}

class UpdateCheckError extends Error {
  readonly code: UpdateErrorCode

  constructor(message: string, code: UpdateErrorCode) {
    super(message)
    this.name = 'UpdateCheckError'
    this.code = code
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

let activeDownloadTempPath: null | string = null
let downloadController: AbortController | null = null
let isDownloading = false
let pendingInstallerLaunched = false
let updateHandlersRegistered = false

function normalizeVersion(value: unknown): string {
  return String(value ?? '').trim().replace(/^v/i, '')
}

function compareVersions(a: string, b: string): number {
  const left = normalizeVersion(a)
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
  const right = normalizeVersion(b)
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
  const length = Math.max(left.length, right.length)

  for (let index = 0; index < length; index += 1) {
    const leftPart = left[index] ?? 0
    const rightPart = right[index] ?? 0
    if (leftPart > rightPart) return 1
    if (leftPart < rightPart) return -1
  }
  return 0
}

function platformName(): string {
  if (process.platform === 'darwin') return 'mac'
  if (process.platform === 'linux') return 'linux'
  return 'win'
}

function joinUrl(base: string, url: string): string {
  return `${String(base).replace(/\/+$/, '')}/${String(url).replace(/^\/+/, '')}`
}

function resolveDownloadUrl(installUrl: string, attachBase: string): string {
  if (/^https?:\/\//i.test(installUrl)) return installUrl
  return joinUrl(attachBase || '', installUrl)
}

function pendingUpdateDir(): string {
  return path.join(app.getPath('userData'), 'pending-update')
}

function pendingUpdateMetaPath(): string {
  return path.join(pendingUpdateDir(), 'pending.json')
}

function safeFileName(value: string): string {
  const name = path
    .basename(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .trim()
  return name || `0i0-update-${Date.now()}.exe`
}

async function readPendingUpdate(): Promise<null | PendingUpdate> {
  try {
    const raw = await fs.readFile(pendingUpdateMetaPath(), 'utf8')
    const parsed = JSON.parse(raw) as PendingUpdate
    if (!parsed?.filePath || !parsed?.version) return null
    return parsed
  } catch {
    return null
  }
}

async function clearPendingUpdate(): Promise<void> {
  await fs.rm(pendingUpdateMetaPath(), { force: true }).catch(() => {})
}

async function writePendingUpdate(pending: PendingUpdate): Promise<void> {
  await fs.mkdir(pendingUpdateDir(), { recursive: true })
  await fs.writeFile(
    pendingUpdateMetaPath(),
    JSON.stringify(pending, null, 2),
    'utf8',
  )
}

/**
 * 更新安装必须保留 NSIS 安装界面，由用户确认安装位置和完成安装。
 * 不要传入 `/S`，否则安装器会在应用退出时静默完成安装。
 */
async function spawnInstaller(filePath: string): Promise<void> {
  const args = ['--updated', '--force-run']

  if (process.platform === 'win32') {
    await assertNsisInstaller(filePath)
  }

  return new Promise((resolve, reject) => {
    const child = spawn(filePath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

async function launchInstallerOnce(filePath: string): Promise<void> {
  if (pendingInstallerLaunched) return
  pendingInstallerLaunched = true
  try {
    await spawnInstaller(filePath)
  } catch (error) {
    pendingInstallerLaunched = false
    throw error
  }
}

async function fetchLatestVersion(
  endpoints: UpdateEndpoints,
): Promise<LatestVersionPayload | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)

  try {
    const url = `${joinUrl(
      endpoints.apiBase,
      'app/version/latest',
    )}?platform=${encodeURIComponent(platformName())}`
    const response = await net.fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    const text = await response.text()
    let envelope: any = {}
    try {
      envelope = text ? JSON.parse(text) : {}
    } catch {
      envelope = {}
    }

    if (response.status === 404) {
      console.warn(`[update] 版本接口不存在（${url}）`)
      return null
    }
    if (!response.ok) {
      throw new UpdateCheckError(
        envelope?.info ||
          envelope?.message ||
          `检查更新失败（HTTP ${response.status}）`,
        'server',
      )
    }

    const businessStatus = Number(envelope?.status ?? response.status)
    if (businessStatus !== 0 && businessStatus !== 200) {
      throw new UpdateCheckError(
        envelope?.info || envelope?.message || '检查更新失败',
        'server',
      )
    }

    const payload = envelope?.data ?? envelope
    if (!payload?.version) {
      // 服务端用 data:null 表示“暂无版本”；其余情况（返回 HTML、字段缺失）
      // 属于配置问题，记录日志方便排查“为什么客户端不提示更新”。
      if (envelope?.data !== null || envelope?.status === undefined) {
        console.warn(
          `[update] 版本接口未返回可用的版本数据（${url}）：${text.slice(0, 200)}`,
        )
      }
      return null
    }
    return payload as LatestVersionPayload
  } finally {
    clearTimeout(timer)
  }
}

async function downloadPackage(
  event: Electron.IpcMainInvokeEvent,
  options: {
    fileName?: string
    autoLaunchInstaller?: boolean
    url: string
    version: string
  },
): Promise<void> {
  if (isDownloading) return
  isDownloading = true
  downloadController = new AbortController()

  const directory = pendingUpdateDir()
  await fs.mkdir(directory, { recursive: true })

  const fileName = safeFileName(options.fileName || '')
  const finalPath = path.join(directory, fileName)
  const temporaryPath = `${finalPath}.download`
  activeDownloadTempPath = temporaryPath
  await fs.rm(temporaryPath, { force: true }).catch(() => {})

  try {
    const response = await net.fetch(options.url, {
      signal: downloadController.signal,
    })
    if (!response.ok || !response.body) {
      throw new Error(`下载更新失败（HTTP ${response.status}）`)
    }

    const total = Number(response.headers.get('content-length') || 0)
    let received = 0
    const source = Readable.fromWeb(response.body as any)
    source.on('data', (chunk) => {
      const chunkLength = Buffer.byteLength(chunk)
      received += chunkLength
      event.sender.send('update:download-progress', {
        bytesPerSecond: 0,
        delta: chunkLength,
        percent: total > 0 ? (received / total) * 100 : 0,
        total,
        transferred: received,
      })
    })

    await pipeline(source, createWriteStream(temporaryPath))
    await fs.rm(finalPath, { force: true }).catch(() => {})
    await fs.rename(temporaryPath, finalPath)

    assertInstallerVersionMatches(fileName, options.version)
    if (process.platform === 'win32') {
      await assertNsisInstaller(finalPath)
    }

    await writePendingUpdate({
      createdAt: new Date().toISOString(),
      fileName,
      filePath: finalPath,
      version: normalizeVersion(options.version),
    })

    event.sender.send('update:downloaded', {
      filePath: finalPath,
      autoLaunchInstaller: Boolean(options.autoLaunchInstaller),
    })

    if (options.autoLaunchInstaller && process.platform === 'win32') {
      await launchInstallerOnce(finalPath)
      setTimeout(() => app.quit(), 300)
    }
  } catch (error) {
    await fs.rm(temporaryPath, { force: true }).catch(() => {})
    if ((error as Error)?.name === 'AbortError') return
    event.sender.send('update:error', {
      message: error instanceof Error ? error.message : String(error),
    })
  } finally {
    activeDownloadTempPath = null
    downloadController = null
    isDownloading = false
  }
}

async function launchPendingInstaller(): Promise<boolean> {
  if (!app.isPackaged || process.platform !== 'win32') return false

  const pending = await readPendingUpdate()
  if (!pending) return false

  try {
    assertInstallerVersionMatches(pending.fileName, pending.version)
  } catch (error) {
    console.error('[update] 待安装包版本不一致，已丢弃:', error)
    await clearPendingUpdate()
    await fs.rm(pending.filePath, { force: true }).catch(() => {})
    return false
  }

  try {
    await fs.access(pending.filePath)
  } catch {
    await clearPendingUpdate()
    return false
  }

  if (compareVersions(pending.version, app.getVersion()) <= 0) {
    await clearPendingUpdate()
    await fs.rm(pending.filePath, { force: true }).catch(() => {})
    return false
  }

  try {
    await launchInstallerOnce(pending.filePath)
    return true
  } catch (error) {
    console.error('[update] 无法启动待安装更新，已丢弃无效安装包:', error)
    await clearPendingUpdate()
    await fs.rm(pending.filePath, { force: true }).catch(() => {})
    return false
  }
}

/**
 * 待安装更新在下一次启动时显示安装器，不再静默安装。
 * 返回值表示安装程序是否已经成功启动，调用方需要退出当前应用。
 */
export async function installPendingUpdateOnBoot(): Promise<boolean> {
  const launched = await launchPendingInstaller()
  if (launched) setTimeout(() => app.quit(), 300)
  return launched
}

/**
 * 用户下载更新后直接退出应用时，也要显示安装器，而不是等到下次启动。
 * 已由“立即安装”或强制更新启动的安装器不会再次打开。
 */
export async function installPendingUpdateOnQuit(): Promise<boolean> {
  return launchPendingInstaller()
}

/**
 * 对比服务端最新版本与本地版本，返回可直接序列化给渲染进程的结果。
 *
 * 注意：安装包版本校验只在“确实存在更高版本”时进行。
 * 历史脏数据（发布记录版本与安装包文件名版本不一致）不应阻断
 * “已是最新版本”的判断，更不能以异常形式被自动检查静默吞掉。
 */
async function checkForUpdate(
  endpoints: UpdateEndpoints,
): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  let latest: LatestVersionPayload | null = null

  try {
    latest = await fetchLatestVersion(endpoints)
  } catch (error) {
    const reason = errorMessage(error)
    console.error('[update] 检查更新失败：', reason)
    return {
      code:
        error instanceof UpdateCheckError && error.code === 'server'
          ? 'server'
          : 'network',
      error: `检查更新失败：${reason}`,
      update: false,
      version: currentVersion,
    }
  }

  if (!latest?.version) {
    return { update: false, version: currentVersion }
  }

  const serverVersion = normalizeVersion(latest.version)
  if (compareVersions(serverVersion, currentVersion) <= 0) {
    return {
      newVersion: serverVersion,
      update: false,
      version: currentVersion,
    }
  }

  try {
    assertInstallerVersionMatches(latest.file_name || '', serverVersion)
  } catch (error) {
    const reason = errorMessage(error)
    console.error('[update] 服务端版本记录不可用：', reason)
    return {
      code: 'package',
      error: `检测到新版本 v${serverVersion}，但服务端安装包信息有误，已暂停更新，请联系管理员。（${reason}）`,
      newVersion: serverVersion,
      update: false,
      version: currentVersion,
    }
  }

  return {
    file_name: latest.file_name || '',
    file_size: Number(latest.file_size || 0),
    install_url: latest.install_url || '',
    is_force: Boolean(Number(latest.is_force ?? 0)),
    newVersion: serverVersion,
    update: true,
    update_log: latest.update_log || '',
    version: currentVersion,
  }
}

export function update(win: Electron.BrowserWindow) {
  if (!updateHandlersRegistered) {
    registerUpdateHandlers()
    updateHandlersRegistered = true
  }

  win.webContents.once('destroyed', () => {
    downloadController?.abort()
    downloadController = null
    isDownloading = false
  })
}

function registerUpdateHandlers() {
  ipcMain.handle(
    'update:check',
    async (_event, endpoints: UpdateEndpoints) => checkForUpdate(endpoints),
  )

  ipcMain.handle(
    'update:start-download',
    async (
      event,
      options: {
        attachBase?: string
        autoLaunchInstaller?: boolean
        fileName?: string
        url: string
        version?: string
      },
    ) => {
      if (!options?.url) {
        throw new Error('更新包下载地址不能为空')
      }

      await downloadPackage(event, {
        autoLaunchInstaller: options.autoLaunchInstaller,
        fileName: options.fileName,
        url: resolveDownloadUrl(options.url, options.attachBase || ''),
        version:
          normalizeVersion(options.version) ||
          normalizeVersion(options.fileName) ||
          String(Date.now()),
      })
    },
  )

  ipcMain.handle('update:cancel-download', async () => {
    downloadController?.abort()
    downloadController = null
    isDownloading = false
    if (activeDownloadTempPath) {
      await fs.rm(activeDownloadTempPath, { force: true }).catch(() => {})
    }
    activeDownloadTempPath = null
    return true
  })

  ipcMain.handle(
    'update:install',
    async (_event, options?: { filePath?: string }) => {
      const pending = await readPendingUpdate()
      const filePath = options?.filePath || pending?.filePath
      if (!filePath) throw new Error('没有可安装的更新包')

      if (process.platform !== 'win32') {
        await shell.openPath(filePath)
        return true
      }

      await launchInstallerOnce(filePath)
      setTimeout(() => app.quit(), 300)
      return true
    },
  )
}
