/**
 * 微信扫码登录窗口（Electron 主进程）。
 *
 * 渲染层调后端拿到授权 URL 后，通过 IPC 让主进程打开一个内嵌窗口展示二维码；
 * 用户扫码确认后微信会重定向到后端回调页，后端把 token 写入缓存，
 * 渲染层轮询拿到 token 后再调 IPC 关闭本窗口。
 */
import { BrowserWindow, ipcMain } from 'electron'
import { loadWindowIcon } from './window-icon'

let wechatLoginWindow: BrowserWindow | null = null

function closeWechatLoginWindow(): void {
  if (wechatLoginWindow && !wechatLoginWindow.isDestroyed()) {
    wechatLoginWindow.close()
  }
  wechatLoginWindow = null
}

/** 在应用内打开微信扫码授权窗口 */
export function openWechatLoginWindow(url: string): void {
  if (wechatLoginWindow && !wechatLoginWindow.isDestroyed()) {
    wechatLoginWindow.focus()
    return
  }

  const parent = BrowserWindow.getFocusedWindow() ?? undefined
  wechatLoginWindow = new BrowserWindow({
    width: 480,
    height: 660,
    minWidth: 400,
    minHeight: 560,
    parent,
    icon: loadWindowIcon(),
    title: '微信扫码登录',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  wechatLoginWindow.on('closed', () => {
    wechatLoginWindow = null
  })

  void wechatLoginWindow.loadURL(url).catch(() => closeWechatLoginWindow())
}

/** 注册微信扫码登录窗口的 IPC 处理器 */
export function registerWechatLoginWindowHandlers(): void {
  ipcMain.handle('wechat-login:open', async (_event, url: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      return { ok: false, error: 'invalid url' }
    }
    openWechatLoginWindow(url)
    return { ok: true }
  })

  ipcMain.handle('wechat-login:close', () => {
    closeWechatLoginWindow()
    return { ok: true }
  })
}
