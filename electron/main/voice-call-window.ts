import { BrowserWindow, ipcMain, screen } from 'electron'
import path from 'node:path'
import { loadWindowIcon } from './window-icon'
import { registerTrustedAppWindow } from './ipc-trust'
import { fileURLToPath } from 'node:url'

/**
 * 独立的语音通话窗口。
 *
 * 之前是主窗口里的浮层：即便不盖遮罩，它仍然被限制在应用窗口范围内，
 * 拖不到副屏，主窗口最小化时也会跟着消失。语音通话的本质是「一边通话
 * 一边干别的」，所以做成真正的 BrowserWindow，无边框、置顶、可拖动。
 *
 * 通话状态（麦克风开关、收音、TTS 播放）活在渲染层，窗口只负责「显示」和
 * 「把挂断/关闭通知回主窗口」。这样不需要在主进程里维护一套媒体状态。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_DIST = path.join(
  process.env.APP_ROOT ?? path.join(__dirname, '../..'),
  'dist',
)
const indexHtml = path.join(RENDERER_DIST, 'index.html')
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL
const WINDOW_TITLE = '语音通话 - 0i0 Studio'

/** 桌面悬浮通话卡：固定尺寸，像系统/IM 的语音小窗，不让它被拉变形。 */
/**
 * 通话窗尺寸按手机竖屏比例。
 *
 * 竖屏能容纳「头像 + 名字 + 状态 + 一排操作键」这类通话卡的经典排版，
 * 320×400 太扁，头像和按钮会挤在一起。改成 360×640 后视觉上更接近
 * 微信语音通话界面，也更符合「正在通话中」这件独立的事。
 */
const WINDOW_WIDTH = 360
const WINDOW_HEIGHT = 640

let voiceCallWindow: BrowserWindow | null = null
/** 发起通话的主窗口：挂断、关闭都要通知它。 */
let openerWebContentsId: number | null = null

function callHash(query: Record<string, string>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value)
  }
  return `/voice-call-window${params.size ? `?${params.toString()}` : ''}`
}

function loadCallUrl(
  window: BrowserWindow,
  query: Record<string, string>,
): void {
  const hash = callHash(query)
  if (VITE_DEV_SERVER_URL) {
    const url = new URL(VITE_DEV_SERVER_URL)
    url.hash = hash
    void window.loadURL(url.toString())
  } else {
    void window.loadFile(indexHtml, { hash })
  }
}

function notifyOpener(channel: string, payload?: unknown): void {
  if (openerWebContentsId === null) return
  const opener = BrowserWindow.getAllWindows().find(
    (window) => window.webContents.id === openerWebContentsId,
  )
  if (opener && !opener.isDestroyed()) {
    opener.webContents.send(channel, payload)
  }
}

export interface VoiceCallWindowOptions {
  /** 会话 uuid：窗口据此拉取角色信息。 */
  conversationId: string
  /** 角色 id：窗口据此读取开场白，接通时主动开口。 */
  agentId?: number
  /** 角色名 / 头像：主窗口传过来，避免新窗口重复请求。 */
  agentName?: string
  avatarUrl?: string
  /** 角色级虚拟生命开关。 */
  virtualLifeEnabled?: boolean
  /** 发起窗口的 webContents id。 */
  openerId?: number
}

export interface VoiceCallEndPayload {
  conversationId: string
  durationSeconds: number
}

export function openVoiceCallWindow(options: VoiceCallWindowOptions): void {
  if (typeof options.openerId === 'number') {
    openerWebContentsId = options.openerId
  }

  const query = {
    conversation: options.conversationId,
    agent: options.agentId ? String(options.agentId) : '',
    name: options.agentName ?? '',
    avatar: options.avatarUrl ?? '',
    life: options.virtualLifeEnabled ? '1' : '',
  }

  if (voiceCallWindow && !voiceCallWindow.isDestroyed()) {
    // 已经开着：换到新会话并提到前面，不重复创建窗口。
    voiceCallWindow.webContents.send('voice-call-window:switch', query)
    voiceCallWindow.show()
    voiceCallWindow.focus()
    return
  }

  /*
   * 贴着主窗口右下角弹出，不正好压住输入框。
   * 主窗口可能在副屏上，所以要按它自己的 bounds 计算，而不是主屏幕。
   */
  const opener = BrowserWindow.getAllWindows().find(
    (window) =>
      openerWebContentsId !== null &&
      window.webContents.id === openerWebContentsId &&
      !window.isDestroyed(),
  )
  const anchor = opener?.getBounds() ?? screen.getPrimaryDisplay().workArea
  const x = Math.round(anchor.x + anchor.width - WINDOW_WIDTH - 24)
  const y = Math.round(anchor.y + anchor.height - WINDOW_HEIGHT - 24)

  voiceCallWindow = new BrowserWindow({
    icon: loadWindowIcon(),
    title: WINDOW_TITLE,
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_WIDTH,
    minHeight: WINDOW_HEIGHT,
    maxWidth: WINDOW_WIDTH,
    maxHeight: WINDOW_HEIGHT,
    x: Math.max(0, x),
    y: Math.max(0, y),
    // 无边框 + 圆角由渲染层画：通话窗是一张浮动通话卡，不需要系统标题栏。
    frame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    // 置顶：通话时切到别的窗口也要能看到挂断按钮。
    alwaysOnTop: true,
    skipTaskbar: false,
    backgroundColor: '#18191c',
    show: false,
    autoHideMenuBar: true,
    // 不设 parent：窗口要能真正脱离主窗口、拖到别的显示器。
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // 通话期间窗口在后台也要继续跑音频，不能被节流。
      backgroundThrottling: false,
      // 独立窗口没有主窗口那次点击手势。不放开自动播放的话，
      // AudioContext 会一直 suspended：VAD 读到全零，看起来像麦克风坏了。
      autoplayPolicy: 'no-user-gesture-required',
    },
  })

  registerTrustedAppWindow(voiceCallWindow, 'voice-call')

  voiceCallWindow.on('page-title-updated', (event) => {
    event.preventDefault()
    voiceCallWindow?.setTitle(WINDOW_TITLE)
  })

  voiceCallWindow.once('ready-to-show', () => {
    if (voiceCallWindow && !voiceCallWindow.isDestroyed()) {
      voiceCallWindow.show()
    }
  })

  // 用户点窗口右上角关闭：等同于挂断，必须通知主窗口停掉收音与播放。
  voiceCallWindow.on('closed', () => {
    voiceCallWindow = null
    notifyOpener('voice-call-window:closed')
  })

  loadCallUrl(voiceCallWindow, query)
}

export function isVoiceCallWebContents(
  contents: Electron.WebContents | null,
): boolean {
  return Boolean(
    contents &&
      voiceCallWindow &&
      !voiceCallWindow.isDestroyed() &&
      voiceCallWindow.webContents === contents,
  )
}

export function closeVoiceCallWindow(
  notify = true,
  payload?: VoiceCallEndPayload,
): void {
  const target = voiceCallWindow
  voiceCallWindow = null
  if (target && !target.isDestroyed()) {
    // 显式挂断由调用方携带时长广播一次；摘掉 closed，避免重复通知。
    target.removeAllListeners('closed')
    target.destroy()
  }
  if (notify) notifyOpener('voice-call-window:closed', payload)
}

export function registerVoiceCallWindowHandlers(): void {
  ipcMain.handle(
    'voice-call-window:open',
    async (event, payload: VoiceCallWindowOptions) => {
      if (!payload || typeof payload.conversationId !== 'string') {
        return { ok: false, error: '缺少会话' }
      }
      openVoiceCallWindow({ ...payload, openerId: event.sender.id })
      return { ok: true }
    },
  )

  // 通话窗自己点「挂断」：关掉自己，并告诉主窗口这一通结束了。
  ipcMain.handle('voice-call-window:hangup', async (event, payload: VoiceCallEndPayload | undefined) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!voiceCallWindow || caller !== voiceCallWindow) {
      return { ok: false }
    }
    closeVoiceCallWindow(true, payload)
    return { ok: true }
  })

  // 通话窗把「界面上的开关状态」同步回主窗口，主窗口据此暂停/恢复收音。
  ipcMain.handle('voice-call-window:state', async (event, payload: unknown) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!voiceCallWindow || caller !== voiceCallWindow) {
      return { ok: false }
    }
    notifyOpener('voice-call-window:state', payload)
    return { ok: true }
  })

  // 自绘顶栏的最小化：系统托盘式的边缘缩，但窗口还在，点回来继续。
  ipcMain.handle('voice-call-window:minimize', async (event) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!voiceCallWindow || caller !== voiceCallWindow) {
      return { ok: false }
    }
    voiceCallWindow.minimize()
    return { ok: true }
  })

  // 自绘顶栏的关闭：走和挂断同样的路径，确保主窗口能收尾。
  ipcMain.handle('voice-call-window:close', async (event, payload: VoiceCallEndPayload | undefined) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!voiceCallWindow || caller !== voiceCallWindow) {
      return { ok: false }
    }
    closeVoiceCallWindow(true, payload)
    return { ok: true }
  })

  // 自绘顶栏的「固定在最顶部」开关。通话是为了边聊边干别的，置顶能不能
  // 由用户随时关掉很重要：某些全屏场景用户就是希望它让位。
  ipcMain.handle('voice-call-window:get-always-on-top', async (event) => {
    const caller = BrowserWindow.fromWebContents(event.sender)
    if (!voiceCallWindow || caller !== voiceCallWindow) {
      return false
    }
    return voiceCallWindow.isAlwaysOnTop()
  })

  ipcMain.handle(
    'voice-call-window:set-always-on-top',
    async (event, value: unknown) => {
      const caller = BrowserWindow.fromWebContents(event.sender)
      if (!voiceCallWindow || caller !== voiceCallWindow) {
        return false
      }
      const next = value === true
      // 'floating' 只压过普通窗口，不盖住系统级弹窗；比 screen-saver 克制。
      voiceCallWindow.setAlwaysOnTop(next, 'floating')
      return next
    },
  )
}
