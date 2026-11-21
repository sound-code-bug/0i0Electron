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
    // 与主窗口保持一致的视觉：无边框 + 渲染层自绘顶栏/外框。
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    show: false,
    autoHideMenuBar: true,
    // 关键：不设 parent，这样窗口能真正脱离主窗口、拖到别的显示器，
    // 也不会随主窗口最小化/关闭而一起消失。
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      sandbox: false,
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
