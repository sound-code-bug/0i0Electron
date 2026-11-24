import { BrowserWindow, ipcMain, nativeImage } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 独立的系统设置窗口。
 *
 * 之前设置是渲染在主窗口 DOM 里的模态框（fixed inset-0 + 全屏遮罩），
 * 被锁死在主窗口内、打开就挡住整个界面。这里改成真正独立的 BrowserWindow：
 * 可拖出主窗口、放副屏，主窗口同时继续聊天。
 *
 * 加载同一个应用的 #/settings-window 路由，共用同一个 preload 与默认 session，
 * 因此 window.settingsStorage（系统文件）、token、localStorage/主题天然共享。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIST = path.join(process.env.APP_ROOT ?? path.join(__dirname, '../..'), 'dist')
const indexHtml = path.join(RENDERER_DIST, 'index.html')
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const WINDOW_TITLE = '设置 - 0i0 Studio'

let settingsWindow: BrowserWindow | null = null
const DEFAULT_SETTINGS_KEY = 'account'

type ThemeMode = 'light' | 'dark' | 'system'

function normalizeThemeMode(value: unknown): ThemeMode | undefined {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : undefined
}

function settingsHash(initialKey?: string, themeMode?: ThemeMode): string {
  const query = new URLSearchParams()
  if (initialKey) query.set('key', initialKey)
  if (themeMode) query.set('themeMode', themeMode)
  return `/settings-window${query.size ? `?${query.toString()}` : ''}`
}

function loadSettingsUrl(
  window: BrowserWindow,
  initialKey?: string,
  themeMode?: ThemeMode,
): void {
  const hash = settingsHash(initialKey, themeMode)
  if (VITE_DEV_SERVER_URL) {
    const url = new URL(VITE_DEV_SERVER_URL)
    url.hash = hash
    void window.loadURL(url.toString())
  } else {
    void window.loadFile(indexHtml, { hash })
  }
}

export function openSettingsWindow(
  initialKey?: string,
  initialThemeMode?: ThemeMode,
): void {
  const key =
    typeof initialKey === 'string' && initialKey
      ? initialKey
      : DEFAULT_SETTINGS_KEY
  const themeMode = normalizeThemeMode(initialThemeMode)

  if (settingsWindow && !settingsWindow.isDestroyed()) {
    // 已存在也回到请求的面板；普通「设置」入口默认回到账户页。
    settingsWindow.webContents.send('settings-window:initial-key', key)
    if (themeMode) {
      settingsWindow.webContents.send('settings-window:changed', {
        __themeMode: themeMode,
      })
    }
    settingsWindow.show()
    settingsWindow.focus()
    return
  }

  settingsWindow = new BrowserWindow({
    title: WINDOW_TITLE,
    width: 1040,
    height: 720,
    minWidth: 720,
    minHeight: 520,
    center: true,
    // 与主窗口保持一致：隐藏原生标题栏，由渲染层自绘顶栏与外框。
    // 同样用 titleBarStyle: 'hidden' 而不是 frame: false —— 保留标准窗口样式位，
    // 边缘缩放、双击标题栏最大化/还原、拖动还原、贴边吸附都交给系统。
    titleBarStyle: 'hidden',
    backgroundColor: '#111111',
    show: false,
    autoHideMenuBar: true,
    // 关键：不设 parent，这样窗口能真正脱离主窗口、拖到别的显示器，
    // 也不会随主窗口最小化/关闭而一起消失。
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      // 不要设 sandbox: false：preload 产物是 CJS 代码（走 require('electron')）
      // 但文件名是 .mjs，关闭沙箱后会被当成 ESM 加载而报
      // "require is not defined in ES module scope"，导致 window.* 全部缺失。
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })

  if (process.platform === 'win32') {
    const iconPath = VITE_DEV_SERVER_URL
      ? path.join(process.env.APP_ROOT ?? '', 'build', 'icon.png')
      : path.join(process.resourcesPath, 'icon.png')
    const loadedIcon = nativeImage.createFromPath(iconPath)
    const icon = loadedIcon.isEmpty()
      ? loadedIcon
      : loadedIcon.resize({ width: 256, height: 256, quality: 'best' })
    if (!icon.isEmpty()) settingsWindow.setIcon(icon)
  }

  settingsWindow.on('page-title-updated', (event) => {
    event.preventDefault()
    settingsWindow?.setTitle(WINDOW_TITLE)
  })

  // 首帧就绪再显示，避免透明窗口先透出桌面闪一下。
  settingsWindow.once('ready-to-show', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.show()
  })

  // 与主窗口一致：最大化 / 全屏时通知渲染层收平外框留白与圆角。
  let lastFrameState: boolean | null = null
  const pushWindowFrameState = () => {
    if (!settingsWindow || settingsWindow.isDestroyed()) return
    const next = settingsWindow.isMaximized() || settingsWindow.isFullScreen()
    lastFrameState = next
    settingsWindow.webContents.send('window:maximized', next)
  }
  settingsWindow.on('maximize', pushWindowFrameState)
  settingsWindow.on('unmaximize', pushWindowFrameState)
  settingsWindow.on('enter-full-screen', pushWindowFrameState)
  settingsWindow.on('leave-full-screen', pushWindowFrameState)
  settingsWindow.webContents.on('did-finish-load', pushWindowFrameState)

  // 与主窗口同样的兜底：被 Aero Snap 甩到边上最大化后再拖回来，
  // 系统不一定补发 unmaximize，只改 bounds，圆角就还原不回来。
  let frameCheckTimer: NodeJS.Timeout | null = null
  settingsWindow.on('resize', () => {
    if (frameCheckTimer) return
    frameCheckTimer = setTimeout(() => {
      frameCheckTimer = null
      if (!settingsWindow || settingsWindow.isDestroyed()) return
      const next =
        settingsWindow.isMaximized() || settingsWindow.isFullScreen()
      if (next === lastFrameState) return
      pushWindowFrameState()
    }, 60)
  })
  // 兜底：3 秒还没 ready 也强制显示，避免加载异常时窗口一直不出现。
  const revealTimer = setTimeout(() => {
    if (settingsWindow && !settingsWindow.isDestroyed() && !settingsWindow.isVisible()) {
      settingsWindow.show()
    }
  }, 3000)

  settingsWindow.on('closed', () => {
    clearTimeout(revealTimer)
    settingsWindow = null
  })

  loadSettingsUrl(settingsWindow, key, themeMode)
}

export function closeSettingsWindow(): void {
  const target = settingsWindow
  settingsWindow = null
  if (target && !target.isDestroyed()) {
    // destroy 不经过可被业务逻辑再次拦截的 close 事件，确保关闭按钮总能生效。
    target.destroy()
  }
}

/**
 * 广播设置变更：设置窗口改了字体/主题等，主窗口需要实时生效。
 * 由渲染层调用，主进程转发给除发送者外的所有窗口。
 */
export function broadcastSettingsChange(senderId: number, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed() || window.webContents.id === senderId) continue
    window.webContents.send('settings-window:changed', payload)
  }
}

export function registerSettingsWindowHandlers(): void {
  ipcMain.handle(
    'settings-window:open',
    async (_event, key?: unknown, themeMode?: unknown) => {
      openSettingsWindow(
        typeof key === 'string' ? key : undefined,
        normalizeThemeMode(themeMode),
      )
      return { ok: true }
    },
  )

  ipcMain.handle('settings-window:close', async (event) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!settingsWindow || settingsWindow.isDestroyed() || caller !== settingsWindow) {
      return { ok: false }
    }
    closeSettingsWindow()
    return { ok: true }
  })

  ipcMain.handle('settings-window:changed', async (event, payload: unknown) => {
    broadcastSettingsChange(event.sender.id, payload)
    return { ok: true }
  })

  // 顶栏的关闭/最小化按钮复用 window:control（内部用 fromWebContents(sender)
  // 定位窗口），无需在这里额外注册。
}

/** 主窗口真正退出时，顺手关掉设置窗口，避免遗留孤儿窗口。 */
export function disposeSettingsWindow(): void {
  closeSettingsWindow()
}
