import { BrowserWindow, ipcMain } from 'electron'
import { loadWindowIcon } from './window-icon'

let paymentWindow: BrowserWindow | null = null

function closePaymentWindow(): void {
  if (paymentWindow && !paymentWindow.isDestroyed()) {
    paymentWindow.close()
  }
  paymentWindow = null
}

function isFinishUrl(target: string): boolean {
  return (
    target.includes('/client/recharge/alipay/return') ||
    target.startsWith('0i0://')
  )
}

/** 在应用内打开支付宝收银台窗口（不跳系统浏览器） */
export function openInAppPayment(url: string): void {
  if (paymentWindow && !paymentWindow.isDestroyed()) {
    paymentWindow.focus()
    return
  }

  const parent = BrowserWindow.getFocusedWindow() ?? undefined
  paymentWindow = new BrowserWindow({
    width: 480,
    height: 760,
    minWidth: 380,
    minHeight: 560,
    parent,
    icon: loadWindowIcon(),
    title: '支付宝支付',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  const finish = (event: Electron.Event, target: string) => {
    if (isFinishUrl(target)) {
      event.preventDefault()
      closePaymentWindow()
    }
  }
  paymentWindow.webContents.on('will-navigate', finish)
  paymentWindow.webContents.on('will-redirect', finish)

  paymentWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (isFinishUrl(target)) {
      closePaymentWindow()
      return { action: 'deny' }
    }
    return { action: 'deny' }
  })

  paymentWindow.on('closed', () => {
    paymentWindow = null
  })

  void paymentWindow.loadURL(url).catch(() => closePaymentWindow())
}

/** 是否是支付宝收银台地址 */
export function isAlipayCheckoutUrl(url: string): boolean {
  return /gateway\.do/i.test(url) && /alipay/i.test(url)
}

/**
 * 应用内支付窗口；支付完成回到 return_url 或 0i0:// 协议时自动关闭。
 */
export function registerPaymentWindowHandlers(): void {
  ipcMain.handle('payment:open', async (_event, url: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      return { ok: false, error: 'invalid url' }
    }
    openInAppPayment(url)
    return { ok: true }
  })

  ipcMain.handle('payment:close', () => {
    closePaymentWindow()
    return { ok: true }
  })
}
