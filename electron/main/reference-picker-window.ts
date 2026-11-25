import { BrowserWindow, ipcMain } from 'electron'
import path from 'node:path'
import { loadWindowIcon } from './window-icon'
import { fileURLToPath } from 'node:url'

/**
 * 独立的「选择参考图」窗口。
 *
 * 之前是主窗口里的模态弹窗（fixed inset-0 + 遮罩），打开就挡住文生图面板。
 * 这里改成真正独立的 BrowserWindow：可以拖到副屏、和主窗口并排，
 * 主窗口仍能看到提示词和强度滑块。
 *
 * 选中结果通过 IPC 回传给发起选择的主窗口（reference-picker-window:selected），
 * 选择器窗口自身不保存任何东西，只把图片转成 data URL 发回去。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIST = path.join(process.env.APP_ROOT ?? path.join(__dirname, '../..'), 'dist')
const indexHtml = path.join(RENDERER_DIST, 'index.html')
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const WINDOW_TITLE = '素材库 - 0i0 Studio'
const DEFAULT_TYPE = 'face'

let referencePickerWindow: BrowserWindow | null = null
/** 发起选择的窗口：选中结果要回传给它的 webContents */
let openerWebContentsId: number | null = null
/**
 * 多选模式：对话页选素材时要能连续挑多张（每个维度一张），
 * 选中后不关闭窗口；文生图那边保持「选一张就关」。
 */
let multiSelect = false

function pickerHash(initialType?: string): string {
  const query = new URLSearchParams()
  if (initialType) query.set('type', initialType)
  return `/reference-picker-window${query.size ? `?${query.toString()}` : ''}`
}

function loadPickerUrl(window: BrowserWindow, initialType?: string): void {
  const hash = pickerHash(initialType)
  if (VITE_DEV_SERVER_URL) {
    const url = new URL(VITE_DEV_SERVER_URL)
    url.hash = hash
    void window.loadURL(url.toString())
  } else {
    void window.loadFile(indexHtml, { hash })
  }
}

/**
 * 打开（或聚焦已存在的）参考图选择窗口。
 *
 * @param initialType 触发窗口的维度，窗口据此定位左侧导航与素材列表
 * @param openerId 发起窗口的 webContents id，选中结果回传给它
 */
export function openReferencePickerWindow(
  initialType?: string,
  openerId?: number,
  multi = false,
): void {
  const type =
    typeof initialType === 'string' && initialType ? initialType : DEFAULT_TYPE
  if (typeof openerId === 'number') openerWebContentsId = openerId
  multiSelect = multi

  if (referencePickerWindow && !referencePickerWindow.isDestroyed()) {
    // 已经开着：切到这次请求的维度，把窗口提到前面，不重复创建。
    referencePickerWindow.webContents.send('reference-picker-window:initial-type', type)
    referencePickerWindow.show()
    referencePickerWindow.focus()
    return
  }

  referencePickerWindow = new BrowserWindow({
    icon: loadWindowIcon(),
    title: WINDOW_TITLE,
    width: 900,
    height: 660,
    minWidth: 720,
    minHeight: 480,
    center: true,
    // 与主窗口/设置窗口一致：隐藏原生标题栏，由渲染层自绘顶栏与外框。
    titleBarStyle: 'hidden',
    backgroundColor: '#111111',
    show: false,
    autoHideMenuBar: true,
    // 不设 parent：窗口要能真正脱离主窗口、拖到别的显示器。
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

  referencePickerWindow.on('page-title-updated', (event) => {
    event.preventDefault()
    referencePickerWindow?.setTitle(WINDOW_TITLE)
  })

  referencePickerWindow.once('ready-to-show', () => {
    if (referencePickerWindow && !referencePickerWindow.isDestroyed()) {
      referencePickerWindow.show()
    }
  })

  // 最大化 / 全屏时通知渲染层收平外框留白与圆角。
  let lastFrameState: boolean | null = null
  const pushWindowFrameState = () => {
    if (!referencePickerWindow || referencePickerWindow.isDestroyed()) return
    const next =
      referencePickerWindow.isMaximized() || referencePickerWindow.isFullScreen()
    lastFrameState = next
    referencePickerWindow.webContents.send('window:maximized', next)
  }
  referencePickerWindow.on('maximize', pushWindowFrameState)
  referencePickerWindow.on('unmaximize', pushWindowFrameState)
  referencePickerWindow.on('enter-full-screen', pushWindowFrameState)
  referencePickerWindow.on('leave-full-screen', pushWindowFrameState)
  referencePickerWindow.webContents.on('did-finish-load', pushWindowFrameState)

  // Aero Snap 兜底：只改 bounds 时系统不一定补发 unmaximize。
  let frameCheckTimer: NodeJS.Timeout | null = null
  referencePickerWindow.on('resize', () => {
    if (frameCheckTimer) return
    frameCheckTimer = setTimeout(() => {
      frameCheckTimer = null
      if (!referencePickerWindow || referencePickerWindow.isDestroyed()) return
      const next =
        referencePickerWindow.isMaximized() || referencePickerWindow.isFullScreen()
      if (next === lastFrameState) return
      pushWindowFrameState()
    }, 60)
  })

  // 兜底：3 秒还没 ready 也强制显示，避免加载异常时窗口一直不出现。
  const revealTimer = setTimeout(() => {
    if (
      referencePickerWindow &&
      !referencePickerWindow.isDestroyed() &&
      !referencePickerWindow.isVisible()
    ) {
      referencePickerWindow.show()
    }
  }, 3000)

  referencePickerWindow.on('closed', () => {
    clearTimeout(revealTimer)
    referencePickerWindow = null
    openerWebContentsId = null
  })

  loadPickerUrl(referencePickerWindow, type)
}

export function closeReferencePickerWindow(): void {
  const target = referencePickerWindow
  referencePickerWindow = null
  if (target && !target.isDestroyed()) {
    target.destroy()
  }
}

export function registerReferencePickerWindowHandlers(): void {
  ipcMain.handle(
    'reference-picker-window:open',
    async (event, initialType?: unknown, multi?: unknown) => {
      openReferencePickerWindow(
        typeof initialType === 'string' ? initialType : undefined,
        event.sender.id,
        multi === true,
      )
      return { ok: true }
    },
  )

  ipcMain.handle('reference-picker-window:close', async (event) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (
      !referencePickerWindow ||
      referencePickerWindow.isDestroyed() ||
      caller !== referencePickerWindow
    ) {
      return { ok: false }
    }
    closeReferencePickerWindow()
    return { ok: true }
  })

  // 窗口底部「已选」托盘里点移除：通知主窗口把该维度的附件删掉。
  ipcMain.handle(
    'reference-picker-window:remove',
    async (event, type?: unknown) => {
      const caller = BrowserWindow.fromWebContents(event.sender)
      if (
        !referencePickerWindow ||
        referencePickerWindow.isDestroyed() ||
        caller !== referencePickerWindow
      ) {
        return { ok: false }
      }
      if (typeof type !== 'string' || !type) return { ok: false }
      const opener =
        openerWebContentsId === null
          ? undefined
          : BrowserWindow.getAllWindows().find(
              (window) => window.webContents.id === openerWebContentsId,
            )
      if (opener && !opener.isDestroyed()) {
        opener.webContents.send('reference-picker-window:removed', { type })
      }
      return { ok: true }
    },
  )

  // 选择器窗口选中后把 data URL 回传给发起窗口，然后自己关掉。
  ipcMain.handle('reference-picker-window:select', async (event, payload: unknown) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (
      !referencePickerWindow ||
      referencePickerWindow.isDestroyed() ||
      caller !== referencePickerWindow
    ) {
      return { ok: false }
    }

    const data = payload as
      | { type?: unknown; dataUrl?: unknown; name?: unknown }
      | undefined
    if (
      !data ||
      typeof data.type !== 'string' ||
      typeof data.dataUrl !== 'string' ||
      !data.dataUrl.startsWith('data:image/')
    ) {
      return { ok: false }
    }

    const opener =
      openerWebContentsId === null
        ? undefined
        : BrowserWindow.getAllWindows().find(
            (window) => window.webContents.id === openerWebContentsId,
          )
    if (opener && !opener.isDestroyed()) {
      opener.webContents.send('reference-picker-window:selected', {
        type: data.type,
        dataUrl: data.dataUrl,
        name: typeof data.name === 'string' ? data.name : undefined,
      })
    }

    // 多选模式：窗口留着，用户可以接着挑别的维度；单次模式选完就关。
    if (!multiSelect) closeReferencePickerWindow()
    return { ok: true }
  })
}

/** 主窗口真正退出时，顺手关掉选择器窗口，避免遗留孤儿窗口。 */
export function disposeReferencePickerWindow(): void {
  closeReferencePickerWindow()
}
