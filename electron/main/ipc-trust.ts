/**
 * 敏感 IPC 的发送方校验（公共实现）。
 *
 * 背景：主窗口启用了 webviewTag，侧边浏览器 / 内嵌第三方页面与应用自身
 * 页面共享同一个 preload 暴露面。只看「调用了哪个通道」不够，必须确认
 * 调用方是应用自己的窗口、主框架，且当前页面仍是应用自身页面
 * （开发服务器同源，或打包后的 dist/index.html 精确路径）。
 * 只看 file:// 前缀是不够的：任意本地 HTML 文件都满足该前缀。
 *
 * 用法：
 * - index.ts 启动时 configureTrustedIpc(...)，创建主窗口后
 *   registerTrustedAppWindow(win, 'main')；
 * - 其它自有窗口（语音通话窗、设置窗）创建后以各自角色登记；
 * - handler 里 denyUntrustedSender(event, channel) 默认只放行主窗口，
 *   确有跨窗口调用需求时显式传 roles，例如语音 ['main', 'voice-call']。
 */
import type { BrowserWindow } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type TrustedWindowRole = 'main' | 'voice-call' | 'settings'

export interface TrustedIpcOptions {
  /** 允许的窗口角色，默认仅主窗口。 */
  roles?: readonly TrustedWindowRole[]
}

let devServerUrl: string | undefined
let rendererIndexHtml = ''
let onDenied: ((channel: string, message: string) => void) | null = null

/** webContents.id -> 角色。窗口关闭时自动注销。 */
const trustedWindows = new Map<number, TrustedWindowRole>()

export function configureTrustedIpc(options: {
  devServerUrl?: string
  rendererIndexHtml: string
  onDenied?: (channel: string, message: string) => void
}): void {
  devServerUrl = options.devServerUrl || undefined
  rendererIndexHtml = options.rendererIndexHtml
  onDenied = options.onDenied ?? null
}

/** 登记一个应用自有窗口；同一窗口重复登记以最新角色为准。 */
export function registerTrustedAppWindow(
  window: BrowserWindow,
  role: TrustedWindowRole,
): void {
  const contentsId = window.webContents.id
  trustedWindows.set(contentsId, role)
  window.once('closed', () => {
    if (trustedWindows.get(contentsId) === role) {
      trustedWindows.delete(contentsId)
    }
  })
}

/**
 * 判断一个 URL 是否属于应用自身的页面：
 * 开发服务器同源，或打包后的 index.html 文件（精确路径，忽略 hash/query）。
 */
export function isTrustedRendererUrl(rawUrl: string): boolean {
  const value = String(rawUrl ?? '').trim()
  if (!value) return false
  if (devServerUrl) {
    try {
      return new URL(value).origin === new URL(devServerUrl).origin
    } catch {
      return false
    }
  }
  if (!value.startsWith('file://') || !rendererIndexHtml) return false
  try {
    const normalize = (item: string) =>
      process.platform === 'win32' ? item.toLowerCase() : item
    return (
      normalize(path.resolve(fileURLToPath(value))) ===
      normalize(path.resolve(rendererIndexHtml))
    )
  } catch {
    return false
  }
}

/**
 * 校验 IPC 发送方；不通过时抛错。
 *
 * 只接受已登记的自有窗口（默认主窗口）的主框架调用，且来源页面必须是
 * 应用自身页面。被导航到外部网页的渲染进程、<webview> guest、
 * 子框架的调用都会被拒绝。
 */
export function assertTrustedIpcSender(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
  channel: string,
  options: TrustedIpcOptions = {},
): void {
  const roles = options.roles ?? ['main']
  const sender = event.sender
  if (!sender || sender.isDestroyed()) {
    throw new Error(`IPC ${channel} 已拒绝：发送方不可用`)
  }
  const role = trustedWindows.get(sender.id)
  if (!role || !roles.includes(role)) {
    throw new Error(
      `IPC ${channel} 已拒绝：来源不是${roles.includes('main') && roles.length === 1 ? '主窗口' : '受信任的应用窗口'}`,
    )
  }
  const frame = event.senderFrame
  if (!frame || frame.parent !== null) {
    throw new Error(`IPC ${channel} 已拒绝：来源不是主框架`)
  }
  const frameUrl = frame.url || sender.getURL()
  if (!isTrustedRendererUrl(frameUrl)) {
    throw new Error(`IPC ${channel} 已拒绝：来源页面不可信（${frameUrl}）`)
  }
}

/** 校验失败时返回错误信息（并记录诊断），通过时返回 null。 */
export function trustedIpcSenderError(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
  channel: string,
  options: TrustedIpcOptions = {},
): string | null {
  try {
    assertTrustedIpcSender(event, channel, options)
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    onDenied?.(channel, message)
    return message
  }
}

/**
 * 拒绝时返回统一的 `{ ok:false, error }`，让工具类 IPC 保持原有返回形状；
 * 通过时返回 null。
 */
export function denyUntrustedSender(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
  channel: string,
  options: TrustedIpcOptions = {},
): { ok: false; error: string } | null {
  const message = trustedIpcSenderError(event, channel, options)
  return message ? { ok: false, error: message } : null
}
