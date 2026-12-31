import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  powerSaveBlocker,
  session,
  shell,
  Tray,
} from 'electron'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import {
  installPendingUpdateOnBoot,
  installPendingUpdateOnQuit,
  update,
} from './update'
import { registerWechatGatewayHandlers } from './wechat-gateway'
import { readCurrentMedia } from './current-media'
import { loadWindowIcon } from './window-icon'
import {
  assertResolvedDesktopPathAllowed,
  setBlockedFoldersSettingsFile,
  availableDesktopDrives,
  desktopWorkspaceRoot,
  isPathInside,
  modelImageDirectory,
  modelOutputDirectory,
  resolveDesktopPath,
} from './desktop-path-policy'
import {
  buildTerminalEnvironment,
  buildTerminalInvocation,
} from './terminal-invocation'
import {
  deleteLocalSkill,
  pruneLocalSkills,
  syncSystemPluginSkills,
  writeLocalSkill,
  type LocalSkillPayload,
  type SystemPluginSkillPayload,
} from './skill-storage'
import {
  SkillRegistry,
  type SkillRegistryChange,
  type SkillRegistrySnapshot,
} from './skill-registry'
import { runSkillScript, type SkillRuntime } from './skill-runner'
import { runWebTool } from './web-tools'
import {
  listSouls,
  loadSoul,
  migrateSouls,
  saveSoul,
} from './soul-storage'
import { executeExternalBrowser } from './external-browser'
import { registerMemoryNoteHandlers } from './memory-notes'
import { registerModelKeyHandlers } from './model-keys'
import { registerAuthTokenHandlers } from './auth-tokens'
import { registerModelProviderHandlers } from './model-provider'
import { registerSettingsStorageHandlers } from './settings-storage'
import {
  isAlipayCheckoutUrl,
  openInAppPayment,
  registerPaymentWindowHandlers,
} from './payment-window'
import { registerWechatLoginWindowHandlers } from './wechat-login-window'
import {
  disposeSettingsWindow,
  registerSettingsWindowHandlers,
} from './settings-window'
import {
  disposeReferencePickerWindow,
  registerReferencePickerWindowHandlers,
} from './reference-picker-window'
import { isVoiceCallWebContents, registerVoiceCallWindowHandlers } from './voice-call-window'
import { disposeVoiceRealtime, registerVoiceRealtimeHandlers } from './voice-realtime'
import { registerUserProfileSyncHandlers } from './user-profile-sync'
import { registerNotificationHandlers } from './notifications'
import { searchDesktopFiles } from './file-search'
import { readLocalDocument } from './document-reader'
import { registerMessageCacheHandlers } from './message-cache'
import {
  readInstalledApps,
  readRunningApps,
  readSystemStatus,
} from './system-tools'
import { runAsAdmin } from './admin-tools'
import {
  registerDesktopControlHandlers,
  disposeDesktopControl,
} from './desktop-control/index'
import { openDesktopTarget } from './open-path'
import {
  assertTrustedIpcSender,
  configureTrustedIpc,
  denyUntrustedSender,
  isTrustedRendererUrl,
  registerTrustedAppWindow,
} from './ipc-trust'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 读回给模型的图片上限：再大就超过多模态请求的可用体积。 */
const MAX_INLINE_IMAGE_BYTES = 12 * 1024 * 1024

const DESKTOP_IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
}

/**
 * 图片类文件返回 MIME，其余返回空串。
 *
 * desktop_read_file 以前只走文本/PDF 解析，读图片会直接抛「不支持的类型」；
 * 模型自己生成的图就存在 images/YYYYMMDD/，必须先识别成图片再读二进制。
 */
function desktopImageMime(filePath: string): string {
  return DESKTOP_IMAGE_MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] ?? ''
}

/**
 * 数据目录统一用项目名 0i0。
 *
 * 之前为了不丢老数据，写死成脚手架名 electron-vite-react。
 * 现在改成 0i0，首次启动时把老目录整体搬过来：能改名就改名（快、原子），
 * 改不了再复制。登录态、对话、本机加密的 Key 都在里面，不能丢。
 */
const APP_DATA_DIR = '0i0'
const LEGACY_DATA_DIRS = ['electron-vite-react', '0i0 Studio']

function resolveUserDataDir(): string {
  const appData = app.getPath('appData')
  const target = path.join(appData, APP_DATA_DIR)

  try {
    if (!fsSync.existsSync(target)) {
      for (const legacy of LEGACY_DATA_DIRS) {
        const from = path.join(appData, legacy)
        if (!fsSync.existsSync(from)) continue
        try {
          fsSync.renameSync(from, target)
        } catch {
          fsSync.cpSync(from, target, { recursive: true })
        }
        break
      }
    }
  } catch {
    // 搬不动就按空目录启动，不能因为迁移挡住启动
  }

  return target
}

app.setPath('userData', resolveUserDataDir())
setBlockedFoldersSettingsFile(
  path.join(app.getPath('userData'), 'app-settings.json'),
)

const APP_DISPLAY_NAME = '0i0 Studio'
const APP_USER_MODEL_ID = 'com.0i0.studio'
app.setName(APP_DISPLAY_NAME)

// The built directory structure
//
// ├─┬ dist-electron
// │ ├─┬ main
// │ │ └── index.js    > Electron-Main
// │ └─┬ preload
// │   └── index.mjs   > Preload-Scripts
// ├─┬ dist
// │ └── index.html    > Electron-Renderer
//
process.env.APP_ROOT = path.join(__dirname, '../..')

export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

// Disable GPU Acceleration for Windows 7
if (process.platform === 'win32' && os.release().startsWith('6.1')) app.disableHardwareAcceleration()

// 开发实例使用独立源码和 Vite 服务，不应被正在运行的安装版抢占单实例锁。
// 正式包仍保持只能启动一个实例，避免托盘、通知和更新任务重复运行。
const isDevelopmentInstance = Boolean(process.env.VITE_DEV_SERVER_URL)
// 始终使用稳定的 AppUserModelID。若开发态把它设成 electron.exe 路径，
// Windows 任务栏会按该 AUMID 取 electron.exe 的默认图标，导致不显示应用 logo。
// 代价是开发态 Windows 系统通知可能被静默丢弃，打包安装版不受影响。
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}
if (!isDevelopmentInstance && !app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let win: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
/**
 * 设置补全（主进程侧状态）：
 * - trayVisible：启动默认开；渲染层启动后经 tray:set-visible 推送云同步设置，
 *   主进程不读云设置。关托盘时若主窗正隐藏，先把主窗显示出来防失联。
 * - minimizeToTray：渲染层经 app:set-minimize-to-tray 同步推送，默认关。
 *   开启且托盘可见时，主窗 minimize 事件后 hide 到托盘（任务栏不留按钮）；
 *   托盘不可见时不 hide，保持普通最小化，防无路可回。
 * - closeBehavior：渲染层经 app:set-close-behavior 同步推送，默认 ask。
 *   ask/minimize 时系统关闭（Alt+F4 等）隐藏到托盘；ask 的确认弹窗仍由
 *   渲染层 X 按钮触发，系统关闭无法弹窗，隐藏后发 window:close-hidden 通知。
 *   防呆：托盘不可见时 ask/minimize 的关闭一律真正退出，绝不只 hide 无路可回。
 * - startHidden：开机自启 startHidden 时登录项带 --hidden，首帧不显示主窗，
 *   托盘点击 / second-instance（无 --hidden）仍可唤醒。
 */
let trayVisible = true
type CloseBehavior = 'ask' | 'minimize' | 'quit'
let closeBehavior: CloseBehavior = 'ask'
let minimizeToTray = false // 渲染层推送，见 app:set-minimize-to-tray
const startHidden = process.argv.includes('--hidden')
let quitUpdateHandled = false
let unreadNotificationCount = 0
const preload = path.join(__dirname, '../preload/index.mjs')

/**
 * 运行时诊断日志：写到 userData 下，白屏/重载后还能看到发生了什么。
 * 只在出问题时增长，正常使用不会写。
 */
function appendDiag(line: string): void {
  try {
    const file = path.join(app.getPath('userData'), 'runtime-diagnostics.log')
    void fs.appendFile(file, `${new Date().toISOString()} ${line}\n`, 'utf8')
  } catch {
    /* 诊断失败不影响主流程 */
  }
}
const indexHtml = path.join(RENDERER_DIST, 'index.html')

// 敏感 IPC 发送方校验的公共实现见 ./ipc-trust：只接受已登记的自有窗口
// （默认主窗口）主框架、且来源页面为应用自身页面（dev 同源 / dist/index.html）。
configureTrustedIpc({
  devServerUrl: VITE_DEV_SERVER_URL,
  rendererIndexHtml: indexHtml,
  onDenied: (channel, message) => appendDiag(`ipc-denied ${channel} ${message}`),
})

function applicationAssetPath(fileName: string) {
  return VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT, 'build', fileName)
    : path.join(process.resourcesPath, fileName)
}

function applicationIconPath() {
  // PNG is the most reliable cross-platform input for nativeImage and Windows
  // taskbar/window icons. The ICO remains the executable/installer resource.
  return applicationAssetPath('icon.png')
}

function applicationExecutableIconPath() {
  return applicationAssetPath('icon.ico')
}

function applicationWindowIcon() {
  return loadWindowIcon()
}

function rebuildTrayMenu() {
  if (!tray) return
  const unreadLabel =
    unreadNotificationCount > 0
      ? `消息通知（${unreadNotificationCount} 条未读）`
      : '消息通知'

  tray.setToolTip(
    unreadNotificationCount > 0
      ? `0i0 · ${unreadNotificationCount} 条未读消息`
      : '0i0',
  )
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '打开 0i0',
        click: () => void showMainWindow(),
      },
      {
        label: unreadLabel,
        click: () => {
          void showMainWindow().then(() => {
            win?.webContents.send('notification:clicked', {
              title: '消息通知',
              body: '',
              route: '/notifications',
            })
          })
        },
      },
      { type: 'separator' },
      {
        label: '退出 0i0',
        click: () => {
          isQuitting = true
          app.quit()
        },
      },
    ]),
  )
}

function updateUnreadNotificationCount(count: number) {
  unreadNotificationCount = count
  rebuildTrayMenu()
  if (process.platform === 'darwin') {
    app.setBadgeCount(count)
  }
}

function createTray() {
  trayVisible = true
  if (tray) return
  const image = nativeImage
    .createFromPath(applicationIconPath())
    .resize({ width: 16, height: 16 })
  tray = new Tray(image)
  tray.on('click', () => void showMainWindow())
  tray.on('double-click', () => void showMainWindow())
  rebuildTrayMenu()
}

function destroyTray() {
  trayVisible = false
  if (tray) {
    tray.destroy()
    tray = null
  }
  // 防呆：托盘关掉时主窗若正隐藏到托盘，立刻显示，避免无入口找回。
  if (win && !win.isDestroyed() && !win.isVisible()) {
    win.show()
    win.focus()
  }
}

async function showMainWindow() {
  if (!win || win.isDestroyed()) {
    await createWindow({ showOnReady: true })
  }
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

async function createWindow(options: { showOnReady?: boolean } = {}) {
  win = new BrowserWindow({
    title: APP_DISPLAY_NAME,
    icon: applicationWindowIcon(),
    // 隐藏原生标题栏，改由 React 渲染层 MenuBar 充当窗口顶栏。
    //
    // 这里用 titleBarStyle: 'hidden'，不用 frame: false：
    // 'hidden' 只是「不画标题栏」，窗口仍然是标准有框窗口，
    // WS_THICKFRAME / WS_MAXIMIZEBOX 这些样式位都还在，于是
    //   边缘缩放热区 = 可见边缘、双击拖拽区最大化/还原、
    //   拖动最大化窗口先还原成原尺寸、Aero Snap 贴边，
    // 全部由系统自己完成，不需要在主进程/渲染层模拟。
    //
    // 同理不要加 transparent: true。可缩放的透明窗口在 Electron 里是
    // 未支持的组合（electron#48421），既会掉原生投影与 Win11 圆角，
    // 也是之前「鼠标要移到阴影上才能拉伸」「双击没反应」的根源。
    titleBarStyle: 'hidden',
    // 首帧渲染前的底色，避免深色主题下闪白（渲染层随后会铺满同色背景）
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111111' : '#ffffff',
    // 先隐藏，等首帧渲染好再显示：透明窗口在加载完成前会透出桌面，容易闪一下
    show: false,
    // 默认窗口大小（打开时居中显示）
    width: 1280,
    height: 800,
    center: true,
    // 最小窗口尺寸：防止窗口缩得太小导致页面布局错乱
    minWidth: 420,
    minHeight: 700,
    webPreferences: {
      preload,
      // 侧边栏浏览器：渲染层 <webview> 标签需要 webviewTag 权限
      webviewTag: true,
      // 允许页面内音频自动播放，避免被当成无交互弹窗拦截。
      autoplayPolicy: 'no-user-gesture-required',
      // 窗口隐藏到托盘后仍要保持主动消息轮询和 WebSocket 活跃。
      backgroundThrottling: false,
      // Warning: Enable nodeIntegration and disable contextIsolation is not secure in production
      // nodeIntegration: true,

      // Consider using contextBridge.exposeInMainWorld
      // Read more on https://www.electronjs.org/docs/latest/tutorial/context-isolation
      // contextIsolation: false,
    },
  })

  if (process.platform === 'darwin' && app.dock) {
    // Dock 在应用启动早期可能还没注册好 AUMID，此时 setIcon 会被忽略。
    // 窗口创建时再设一次，确保图标落地。
    const dockIcon = loadWindowIcon()
    if (dockIcon && !dockIcon.isEmpty()) app.dock.setIcon(dockIcon)
  }

  if (process.platform === 'win32') {
    const taskbarIcon = applicationWindowIcon()
    // 图标文件缺失时 loadWindowIcon 返回 undefined，不能直接调 isEmpty()。
    // 这里必须判空，否则抛错会中断后面的 setAppDetails，
    // Windows 任务栏就回退到 electron.exe 的默认图标。
    if (taskbarIcon && !taskbarIcon.isEmpty()) win.setIcon(taskbarIcon)
    win.setAppDetails({
      appId: APP_USER_MODEL_ID,
      appIconPath: applicationExecutableIconPath(),
      appIconIndex: 0,
      relaunchCommand: process.execPath,
      relaunchDisplayName: APP_DISPLAY_NAME,
    })
  }

  // 页面自己的 document.title 不覆盖任务栏悬停名称。
  registerTrustedAppWindow(win, 'main')

  win.on('page-title-updated', (event) => {
    event.preventDefault()
    win?.setTitle(APP_DISPLAY_NAME)
  })

  win.on('close', (event) => {
    if (isQuitting) return
    // quit：真退出。托盘不可见时 ask/minimize 也真退出（防呆，见状态注释），
    // 否则隐藏后没有任何入口能把窗口找回来。
    if (closeBehavior === 'quit' || !trayVisible || !tray) {
      event.preventDefault()
      isQuitting = true
      app.quit()
      return
    }
    event.preventDefault()
    win?.hide()
    // 通知渲染层：本次是系统关闭被隐藏（ask 无法弹窗），渲染层可选提示。
    win?.webContents.send('window:close-hidden', { closeBehavior })
  })

  // 最小化到托盘：只挂主窗（设置窗等子窗最小化不连带隐藏主窗）。
  // minimize 事件在窗口已最小化后派发，此时 hide() 把任务栏按钮一并收走；
  // 托盘点击走 showMainWindow：restore + show + focus，可正常找回。
  // 防呆：托盘不可见时绝不 hide，保持普通最小化到任务栏。
  win.on('minimize', () => {
    if (!minimizeToTray || !trayVisible || !tray) return
    if (!win || win.isDestroyed()) return
    win.hide()
  })

  // 窗口外框由渲染层自绘（透明窗口 + CSS 圆角描边）：
  // 最大化 / 全屏时要把圆角收掉，否则四角会透出桌面。
  let lastFrameState: boolean | null = null
  const pushWindowFrameState = (animate = true) => {
    if (!win || win.isDestroyed()) return
    const next = win.isMaximized() || win.isFullScreen()
    lastFrameState = next
    win.webContents.send('window:maximized', next, animate)
  }
  win.on('maximize', () => pushWindowFrameState())
  win.on('unmaximize', () => pushWindowFrameState())
  win.on('enter-full-screen', () => pushWindowFrameState())
  win.on('leave-full-screen', () => pushWindowFrameState())

  // 兜底：最大化之后用鼠标拖边缘把它拉小（或 Aero Snap 甩到边上），
  // Windows 只改窗口 bounds，不一定补发 unmaximize，渲染层就会一直
  // 当成最大化 —— 圆角、描边、投影全都收不回来。
  // 延后一拍再判定：maximize / unmaximize 是同步派发的，先让它们把
  // lastFrameState 更新掉，这里只处理「状态变了但没人通知」的情况，
  // 避免和正常路径抢着推送，把放大动画顶掉。
  // 60ms 远小于一次拖拽的时长，用户感知不到延迟；状态没变时直接不发。
  let frameCheckTimer: NodeJS.Timeout | null = null
  win.on('resize', () => {
    if (frameCheckTimer) return
    frameCheckTimer = setTimeout(() => {
      frameCheckTimer = null
      if (!win || win.isDestroyed()) return
      const next = win.isMaximized() || win.isFullScreen()
      if (next === lastFrameState) return
      // 此刻用户正在连续拖动，补间会和拖动打架，静默同步即可
      appendDiag(`frame-state resync via resize maximized=${next}`)
      pushWindowFrameState(false)
    }, 60)
  })

  // 双击拖拽区（HTCAPTION）切换最大化 / 还原。
  // 窗口现在是 titleBarStyle: 'hidden'，样式位齐全，系统本身就会处理；
  // 这里只是兜底：双击后先等 160ms，若系统已经把状态改掉就什么都不做，
  // 避免一次双击被处理两次。系统完全不响应时才手动切换。
  // 有些环境窗口类没有 CS_DBLCLKS，不发 WM_NCLBUTTONDBLCLK，
  // 再用两次非客户区抬起（间隔 <600ms）补一条判定路径。
  if (process.platform === 'win32') {
    const WM_NCLBUTTONUP = 0x00a2
    const WM_NCLBUTTONDBLCLK = 0x00a4
    // 上一次双击被处理的时间，用来让两条检测路径互斥
    let dblclickHandledAt = 0

    // 这两个消息的 wParam 是 hit-test code。只对标题栏（HTCAPTION=2）响应，
    // 免得在边框上连点两下也把窗口最大化。读不出来时按标题栏处理 ——
    // 宁可多响应一次，也别让双击整个失灵。
    const isCaptionHit = (wParam?: Buffer): boolean => {
      try {
        if (!wParam || wParam.length < 4) return true
        const code = wParam.readInt32LE(0)
        if (!Number.isInteger(code) || code < 0 || code > 20) return true
        return code === 2
      } catch {
        return true
      }
    }

    const toggleAfterSystemCheck = (wasMaximized: boolean, reason: string) => {
      setTimeout(() => {
        if (!win || win.isDestroyed()) return
        if (win.isMaximized() !== wasMaximized) return
        appendDiag(`titlebar-dblclick ${reason} toggle from=${wasMaximized}`)
        if (wasMaximized) win.unmaximize()
        else win.maximize()
      }, 160)
    }

    // 主路径：系统确实派发了非客户区双击
    win.hookWindowMessage(WM_NCLBUTTONDBLCLK, (wParam) => {
      if (!win || win.isDestroyed()) return
      if (!isCaptionHit(wParam)) return
      dblclickHandledAt = Date.now()
      appendDiag(`titlebar-dblclk received maximized=${win.isMaximized()}`)
      toggleAfterSystemCheck(win.isMaximized(), 'dblclk')
    })

    // 兜底：有些环境下系统根本不派发 WM_NCLBUTTONDBLCLK（窗口类没有
    // CS_DBLCLKS），两次非客户区点击的抬起会紧挨着到来，按间隔自己判定。
    // 用抬起而不是按下，是为了避开系统「按住标题栏进入移动循环」的那一段。
    let lastCaptionUpAt = 0
    win.hookWindowMessage(WM_NCLBUTTONUP, (wParam) => {
      if (!win || win.isDestroyed()) return
      if (!isCaptionHit(wParam)) return
      const now = Date.now()
      const isSecondUp = now - lastCaptionUpAt < 600
      lastCaptionUpAt = now
      if (!isSecondUp) return
      // 已经走 dblclk 路径处理过，别再来一次
      if (now - dblclickHandledAt < 800) return
      dblclickHandledAt = now
      appendDiag('titlebar-dblclk inferred from caption up pair')
      toggleAfterSystemCheck(win.isMaximized(), 'down-pair')
    })
  }

  win.on('closed', () => {
    win = null
  })

  /*
   * media（麦克风 / 摄像头）权限的放行范围。
   *
   * 之前只允许 `webContents === win.webContents` 的主窗口，于是语音通话
   * 那个独立 BrowserWindow 的 getUserMedia 一律被拒——表现就是波形一条
   * 直线、识别永远收不到声音，而且因为没有异常弹窗，很难看出是权限问题。
   *
   * 现在按「是不是我们自己的应用窗口」判断：主窗口、语音通话窗口、
   * 设置窗口都来自同一个 preload 与同一个源，可以放行；侧边浏览器和
   * 内嵌第三方页面继续拒绝，摄像头不会被任意网页调用。
   */
  const trustedMediaOrigins = new Set<string>()
  const rememberTrustedOrigin = (url: string): void => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'file:') {
        // 打包后是 file:// 加载本地 dist，没有可用 origin，单独标记。
        trustedMediaOrigins.add('file://')
        return
      }
      trustedMediaOrigins.add(parsed.origin)
    } catch {
      // 非法 URL 忽略
    }
  }
  if (VITE_DEV_SERVER_URL) rememberTrustedOrigin(VITE_DEV_SERVER_URL)
  rememberTrustedOrigin('file://')

  /**
   * 是否是「本项目自己的窗口」。
   *
   * 不用 URL 白名单做唯一依据：打包后是 file:// 加载 dist/index.html，
   * 所有本地页面共享同一个 file:// 源，光看 origin 分不出是不是我们的页面。
   * 改用「加载的是我们打包的 index.html 路径」这个硬条件，再叠加开发态的
   * dev server origin，两侧都能准确判断，又不会顺带放行别的本地文件。
   */
  /*
   * 打包运行时窗口加载的是 file:// 形式的 index.html。
   * 这里把它转成可比较的前缀：pathToFileURL 会处理盘符与转义，
   * 直接拼 "file://" 在含空格或中文的安装路径下会对不上。
   */
  const distIndexPath = VITE_DEV_SERVER_URL
    ? ''
    : pathToFileURL(indexHtml).href
  const isTrustedMediaSource = (
    contents: Electron.WebContents | null,
  ): boolean => {
    if (!contents) return false
    if (contents === win?.webContents) return true
    if (isVoiceCallWebContents(contents)) return true
    const url = contents.getURL()
    if (!url) return false
    if (url.startsWith('file://')) {
      return distIndexPath !== '' && url.startsWith(distIndexPath)
    }
    try {
      return trustedMediaOrigins.has(new URL(url).origin)
    } catch {
      return false
    }
  }

  session.defaultSession.setPermissionCheckHandler(
    (webContents, permission, requestingOrigin) => {
      if (permission !== 'media') return false
      if (isTrustedMediaSource(webContents)) return true
      // 部分 Chromium 权限预检不带 webContents，只带 origin。
      // file:// 不能只看 origin：会把别的本地页面一起放行。
      return Boolean(
        requestingOrigin &&
          requestingOrigin !== 'file://' &&
          trustedMediaOrigins.has(requestingOrigin),
      )
    },
  )
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      const allowed = permission === 'media' && isTrustedMediaSource(webContents)
      /*
       * 记一条授权结果。
       *
       * media 权限被拒时渲染层只会得到一个 NotAllowedError，看不出是
       * 「窗口不在白名单」还是系统层面没给权限。这行日志能直接区分两者：
       * 如果这里打印 allowed=true 但用户仍然听到「权限被拒绝」，
       * 问题就在 Windows 的设备隐私设置，而不是应用代码。
       */
      if (permission === 'media') {
        console.info(
          '[permission] media request allowed=' + allowed +
          ' url=' + (webContents?.getURL() ?? '(null)'),
        )
      }
      callback(allowed)
    },
  )

  if (VITE_DEV_SERVER_URL) { // #298
    win.loadURL(VITE_DEV_SERVER_URL)
    // 不自动打开 DevTools：禁用硬件加速后走 WARP 软渲染，
    // DevTools 会创建第二窗口，触发软件合成线程满核自旋 → 未响应。
    // 需要调试时按 Ctrl+Shift+I 手动打开。
  } else {
    win.loadFile(indexHtml)
  }

  // 透明窗口先隐藏，首帧就绪再显示；再加一道兜底，避免加载异常时窗口一直不出现。
  let revealed = false
  const revealWindow = () => {
    if (revealed || !win || win.isDestroyed()) return
    revealed = true
    // --hidden（开机自启静默启动）：首帧与 4 秒兜底都不显示；
    // 托盘点击 / second-instance 走 showMainWindow 显式 show，不受影响。
    if (options.showOnReady === false) return
    win.show()
  }
  win.once('ready-to-show', revealWindow)
  setTimeout(revealWindow, 4000)

  // Test actively push message to the Electron-Renderer
  win.webContents.on('did-finish-load', () => {
    win?.webContents.send('main-process-message', new Date().toLocaleString())
    // 首次加载补发一次窗口状态，避免最大化启动时外壳仍按圆角渲染
    pushWindowFrameState()
  })

  // 版本标记：用来确认跑的是不是带隐藏窗口抓取的新主进程
  appendDiag('app-ready web-tools=hidden-window-v2')

  // 渲染进程崩溃日志：用于确认“页面自动重载”是否由渲染进程崩溃引起
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[main] 渲染进程崩溃: reason=' + details.reason + ' exitCode=' + details.exitCode)
    appendDiag(`render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })

  win.webContents.on('unresponsive', () => {
    console.error('[main] 渲染进程无响应')
    appendDiag('renderer-unresponsive')
  })

  win.webContents.on('did-fail-load', (_event, code, description, url) => {
    appendDiag(`did-fail-load code=${code} ${description} ${url}`)
  })

  win.webContents.on('did-finish-load', () => {
    appendDiag('did-finish-load')
  })

  // 阻止 Ctrl+R / F5 刷新整个应用（避免误触导致对话状态丢失）
  win.webContents.on('before-input-event', (event, input) => {
    const key = String(input.key || '')
    const isReloadShortcut =
      ((input.control || input.meta) && key.toLowerCase() === 'r') || key === 'F5'
    if (isReloadShortcut) {
      event.preventDefault()
      return
    }
    // 调试入口：F12 或 Ctrl+Shift+I。仅开发态可用，生产包禁止打开 DevTools。
    const isDevTools =
      key === 'F12' ||
      ((input.control || input.meta) && input.shift && key.toLowerCase() === 'i')
    if (isDevTools) {
      event.preventDefault()
      if (!app.isPackaged) win?.webContents.toggleDevTools()
    }
  })

  // 主窗口只允许停留在自身页面：外部站点通过系统浏览器打开，
  // 避免 preload 暴露的能力被导航到任意网页后滥用。
  const guardNavigation = (event: Electron.Event, url: string) => {
    if (isTrustedRendererUrl(url)) return
    event.preventDefault()
    appendDiag(`navigation-blocked url=${url}`)
  }
  win.webContents.on('will-navigate', guardNavigation)
  win.webContents.on('will-redirect', guardNavigation)

  // Make all links open with the browser, not with the application
  win.webContents.setWindowOpenHandler(({ url }) => {
    // Google 登录必须保留独立窗口，才能把授权结果回传给当前应用。
    if (url.startsWith('https://accounts.google.com/')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          parent: win ?? undefined,
          width: 500,
          height: 650,
          autoHideMenuBar: true,
        },
      }
    }
    if (isAlipayCheckoutUrl(url)) {
      openInAppPayment(url)
      return { action: 'deny' }
    }
    if (url.startsWith('https:')) shell.openExternal(url)
    return { action: 'deny' }
  })

  // Auto update
  update(win, assertTrustedIpcSender)
}

app.whenReady().then(async () => {
  // macOS 开发态下 Dock 图标默认取 electron 可执行文件的原子图标，
  // 不会跟随 BrowserWindow 的 icon。必须显式设置才会显示应用 logo。
  // 打包版 .app 的 Info.plist 已指向新 icns，这里重复设置也无害。
  if (process.platform === 'darwin' && app.dock) {
    const dockIcon = loadWindowIcon()
    if (dockIcon && !dockIcon.isEmpty()) app.dock.setIcon(dockIcon)
  }
  registerWechatGatewayHandlers()
  registerMemoryNoteHandlers()
  registerModelKeyHandlers()
  registerAuthTokenHandlers()
  registerModelProviderHandlers()
  registerSettingsStorageHandlers()
  registerPaymentWindowHandlers()
  registerWechatLoginWindowHandlers()
  registerSettingsWindowHandlers()
  registerUserProfileSyncHandlers()
  registerReferencePickerWindowHandlers()
  registerVoiceCallWindowHandlers()
  registerVoiceRealtimeHandlers()
  registerMessageCacheHandlers()
  registerNotificationHandlers({
    getWindow: () => win,
    showWindow: () => void showMainWindow(),
    iconPath: applicationIconPath(),
    onUnreadCountChange: updateUnreadNotificationCount,
  })
  // 灵魂与技能是两套目录：SOUL.md 只存人格，SKILL.md 只存可执行技能。
  // 两个目录都放在安装目录外侧，升级替换应用文件时不会被覆盖。
  await Promise.all([
    fs.mkdir(localSoulRoot(), { recursive: true }).catch(() => { }),
    fs.mkdir(localSkillBaseRoot(), { recursive: true }).catch(() => { }),
  ])
  // 历史上的明文 SOUL.md 迁成加密文件；失败会保留明文，下次启动重试。
  try {
    const migrated = await migrateSouls(localSoulRoot())
    if (migrated > 0) {
      console.log(`[soul] migrated ${migrated} plaintext soul file(s) to encrypted storage`)
    }
  } catch (error) {
    console.warn('[soul] migration failed', error)
  }
  const installing = await installPendingUpdateOnBoot()
  if (installing) return
  createTray()
  registerDesktopControlHandlers()
  await createWindow({ showOnReady: !startHidden })
})

// GPU / 子进程崩溃：白屏最常见的来源，必须留痕
app.on('child-process-gone', (_event, details) => {
  appendDiag(
    `child-process-gone type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`,
  )
})

// 侧边栏 webview 允许页面发起 window.open，但主进程统一接管新窗口请求：
// target=_blank 的 http(s) 链接转交侧栏新建标签页，其余协议直接拒绝。
let sidebarDownloadLoggerReady = false
function ensureSidebarDownloadLogger(): void {
  if (sidebarDownloadLoggerReady) return
  sidebarDownloadLoggerReady = true
  try {
    session.fromPartition('persist:browser-sidebar').on('will-download', (_e, item) => {
      appendDiag(`webview will-download url=${item.getURL()} file=${item.getFilename()}`)
    })
  } catch {
    /* 诊断失败不影响主流程 */
  }
}

app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return
  ensureSidebarDownloadLogger()
  contents.setWindowOpenHandler(({ url }) => {
    appendDiag(`webview window-open url=${url}`)
    if (/^https?:\/\//i.test(url) && win && !win.isDestroyed()) {
      win.webContents.send('browser:open-tab', url)
    }
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    appendDiag(`webview will-navigate url=${url}`)
    if (!/^https?:\/\//i.test(url)) event.preventDefault()
  })
  contents.on('will-redirect', (_event, url) => {
    appendDiag(`webview will-redirect url=${url}`)
  })
  contents.on('did-start-navigation', (_event, url, _isInPlace, isMainFrame) => {
    if (isMainFrame) appendDiag(`webview did-start-navigation url=${url}`)
  })
})

app.on('window-all-closed', () => {  win = null
  // 关闭窗口只隐藏到托盘，由托盘菜单显式退出。
})

app.on('second-instance', (_event, argv) => {
  // 登录项在已运行时再次拉起（带 --hidden）不要把窗口弹出来。
  if (argv.includes('--hidden')) return
  void showMainWindow()
})

app.on('activate', () => {
  void showMainWindow()
})

app.on('before-quit', (event) => {
  // 保持唤醒 / 全局快捷键随应用退出释放，不留系统级占用。
  stopKeepAwake()
  globalShortcut.unregisterAll()
  for (const registry of skillRegistries.values()) registry.stop()
  skillRegistries.clear()
  skillRegistryStarting.clear()
  isQuitting = true
  disposeDesktopControl()
  disposeVoiceRealtime()
  // 真正退出时关掉独立设置窗口，避免主窗口隐藏到托盘后留下孤儿窗口。
  disposeSettingsWindow()
  disposeReferencePickerWindow()
  if (quitUpdateHandled) return

  // 给已下载的安装包一次可见启动的机会；安装器启动后再继续正常退出。
  quitUpdateHandled = true
  event.preventDefault()
  void installPendingUpdateOnQuit().finally(() => app.quit())
})

// New window example arg: new windows url
ipcMain.handle('window:control', (event, action: 'minimize' | 'maximize' | 'restore' | 'close') => {
  const target = BrowserWindow.fromWebContents(event.sender)
  if (!target) return false

  if (action === 'minimize') {
    target.minimize()
    return true
  }
  if (action === 'restore') {
    // 只还原，不切换：菜单里的「还原」在非最大化时应是禁用的，
    // 这里再兜一层，避免误把普通窗口也走一遍恢复流程。
    if (target.isMaximized()) target.unmaximize()
    else if (target.isMinimized()) target.restore()
    else if (target.isFullScreen()) target.setFullScreen(false)
    return true
  }
  if (action === 'maximize') {
    if (target.isMaximized()) target.unmaximize()
    else target.maximize()
    return true
  }
  if (action === 'close') {
    target.close()
    return true
  }
  return false
})

/**
 * 真正退出应用：关闭确认弹窗的「直接退出」用。
 * close 事件里 isQuitting 为 false 时会拦截到托盘，所以退出必须先置位。
 */
ipcMain.handle('app:quit', () => {
  isQuitting = true
  app.quit()
  return true
})

/** 「关于」页展示的应用版本：开发态读项目 package.json，安装包读打包时写入的 version */
ipcMain.handle('app:get-version', () => app.getVersion())

/**
 * 设置补全 IPC（具名 API window.appSettings，通道登记在 preload NAMED_*）。
 * 设置面板在独立设置窗里，因此这些通道放行 main + settings 两个可信角色；
 * webview / 外部页面仍被 ipc-trust 拒绝。
 */
const APP_SETTINGS_ROLES = { roles: ['main', 'settings'] as const }

interface LoginItemState {
  supported: boolean
  openAtLogin: boolean
  startHidden: boolean
  reason?: string
}

function loginItemState(): LoginItemState {
  // 开发态 process.execPath 指向 electron 本体，写登录项只会开机拉起
  // electron 空壳，如实报不支持，不假装已开启。Linux 无此 API 同样不支持。
  if (!app.isPackaged) {
    return {
      supported: false,
      openAtLogin: false,
      startHidden: false,
      reason: '开发态不支持开机自启，请在打包版中设置',
    }
  }
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    return {
      supported: false,
      openAtLogin: false,
      startHidden: false,
      reason: '当前平台不支持开机自启',
    }
  }
  // Windows 登录项按 path+args 匹配，--hidden 与无参是两条不同记录，
  // 两个变体都查，才能如实报 openAtLogin / startHidden。
  const plain = app.getLoginItemSettings({ path: process.execPath, args: [] })
  const hidden = app.getLoginItemSettings({
    path: process.execPath,
    args: ['--hidden'],
  })
  return {
    supported: true,
    openAtLogin: plain.openAtLogin || hidden.openAtLogin,
    startHidden: hidden.openAtLogin,
  }
}

ipcMain.handle('app:get-login-item', (event) => {
  assertTrustedIpcSender(event, 'app:get-login-item', APP_SETTINGS_ROLES)
  return loginItemState()
})

ipcMain.handle(
  'app:set-login-item',
  (event, input: { openAtLogin?: unknown; startHidden?: unknown } = {}) => {
    assertTrustedIpcSender(event, 'app:set-login-item', APP_SETTINGS_ROLES)
    const before = loginItemState()
    if (!before.supported) {
      return { ...before, ok: false, error: before.reason }
    }
    if (typeof input?.openAtLogin !== 'boolean') {
      return { ...before, ok: false, error: 'openAtLogin 必须是布尔值' }
    }
    const openAtLogin = input.openAtLogin
    const wantHidden = openAtLogin && input.startHidden === true
    try {
      app.setLoginItemSettings({
        openAtLogin,
        path: process.execPath,
        args: wantHidden ? ['--hidden'] : [],
      })
      if (!openAtLogin) {
        // 两个参数变体都清，避免旧的 --hidden 登录项残留。
        app.setLoginItemSettings({
          openAtLogin: false,
          path: process.execPath,
          args: ['--hidden'],
        })
      }
    } catch (error) {
      return {
        ...loginItemState(),
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
    // 回读系统真实状态再返回，不拿请求值冒充结果。
    return { ...loginItemState(), ok: true }
  },
)

/** 打开应用数据目录：路径固定 userData，不接受渲染层传入的任意路径。 */
ipcMain.handle('app:open-user-data-directory', async (event) => {
  assertTrustedIpcSender(
    event,
    'app:open-user-data-directory',
    APP_SETTINGS_ROLES,
  )
  const target = app.getPath('userData')
  const error = await shell.openPath(target)
  return error
    ? { ok: false, path: target, error }
    : { ok: true, path: target }
})

/** 最小化到托盘：托盘不可见时拒绝隐藏（返回 false），防无路可回。 */
ipcMain.handle('window:hide-to-tray', (event) => {
  assertTrustedIpcSender(event, 'window:hide-to-tray', APP_SETTINGS_ROLES)
  if (!trayVisible || !tray || !win || win.isDestroyed()) return false
  win.hide()
  return true
})

ipcMain.handle('tray:get-visible', (event) => {
  assertTrustedIpcSender(event, 'tray:get-visible', APP_SETTINGS_ROLES)
  return { visible: trayVisible && Boolean(tray) }
})

ipcMain.handle('tray:set-visible', (event, visible: unknown) => {
  assertTrustedIpcSender(event, 'tray:set-visible', APP_SETTINGS_ROLES)
  if (visible === true) createTray()
  else if (visible === false) destroyTray()
  return { visible: trayVisible && Boolean(tray) }
})

ipcMain.handle('app:get-close-behavior', (event) => {
  assertTrustedIpcSender(event, 'app:get-close-behavior', APP_SETTINGS_ROLES)
  return { closeBehavior }
})

/**
 * 同步推送通道（ipcRenderer.send）：渲染层启动后与每次改设置时推送，
 * 保证 Alt+F4 到达主进程 close 事件前 closeBehavior 已是最新值。
 */
ipcMain.on('app:set-close-behavior', (event, behavior: unknown) => {
  try {
    assertTrustedIpcSender(event, 'app:set-close-behavior', APP_SETTINGS_ROLES)
  } catch {
    return
  }
  if (
    behavior === 'ask' ||
    behavior === 'minimize' ||
    behavior === 'quit'
  ) {
    closeBehavior = behavior
  }
})

/**
 * 同步推送通道（ipcRenderer.send）：渲染层启动后与每次改设置时推送
 * 「最小化到托盘」偏好，主进程 minimize 事件按此决定是否 hide。
 */
ipcMain.on('app:set-minimize-to-tray', (event, enabled: unknown) => {
  try {
    assertTrustedIpcSender(event, 'app:set-minimize-to-tray', APP_SETTINGS_ROLES)
  } catch {
    return
  }
  if (typeof enabled === 'boolean') {
    minimizeToTray = enabled
  }
})

/**
 * 应用行为：保持唤醒（powerSaveBlocker prevent-display-sleep）与
 * 全局快捷键（Ctrl+Shift+O 显示/隐藏主窗口）。
 * 状态只活在主进程内存里，偏好由渲染层保存并在启动后推送；
 * 每次设置都回读真实状态返回，快捷键被其它程序占用时如实报 ok=false。
 */
const GLOBAL_SHORTCUT_ACCELERATOR = 'CommandOrControl+Shift+O'
let keepAwakeBlockerId: number | null = null

function appBehaviorState() {
  return {
    keepAwake:
      keepAwakeBlockerId !== null &&
      powerSaveBlocker.isStarted(keepAwakeBlockerId),
    globalShortcut: globalShortcut.isRegistered(GLOBAL_SHORTCUT_ACCELERATOR),
    accelerator: GLOBAL_SHORTCUT_ACCELERATOR,
  }
}

function stopKeepAwake() {
  if (keepAwakeBlockerId !== null) {
    if (powerSaveBlocker.isStarted(keepAwakeBlockerId)) {
      powerSaveBlocker.stop(keepAwakeBlockerId)
    }
    keepAwakeBlockerId = null
  }
}

function toggleMainWindowFromShortcut() {
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) {
    win.hide()
    return
  }
  void showMainWindow()
}

ipcMain.handle('app:get-app-behavior', (event) => {
  assertTrustedIpcSender(event, 'app:get-app-behavior', APP_SETTINGS_ROLES)
  return appBehaviorState()
})

ipcMain.handle('app:set-keep-awake', (event, enabled: unknown) => {
  assertTrustedIpcSender(event, 'app:set-keep-awake', APP_SETTINGS_ROLES)
  if (typeof enabled !== 'boolean') {
    return { ...appBehaviorState(), ok: false, error: 'enabled 必须是布尔值' }
  }
  try {
    if (enabled) {
      if (!appBehaviorState().keepAwake) {
        keepAwakeBlockerId = powerSaveBlocker.start('prevent-display-sleep')
      }
    } else {
      stopKeepAwake()
    }
  } catch (error) {
    return {
      ...appBehaviorState(),
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
  return { ...appBehaviorState(), ok: true }
})

ipcMain.handle('app:set-global-shortcut', (event, enabled: unknown) => {
  assertTrustedIpcSender(event, 'app:set-global-shortcut', APP_SETTINGS_ROLES)
  if (typeof enabled !== 'boolean') {
    return { ...appBehaviorState(), ok: false, error: 'enabled 必须是布尔值' }
  }
  if (!enabled) {
    globalShortcut.unregister(GLOBAL_SHORTCUT_ACCELERATOR)
    return { ...appBehaviorState(), ok: true }
  }
  if (globalShortcut.isRegistered(GLOBAL_SHORTCUT_ACCELERATOR)) {
    return { ...appBehaviorState(), ok: true }
  }
  const registered = globalShortcut.register(
    GLOBAL_SHORTCUT_ACCELERATOR,
    toggleMainWindowFromShortcut,
  )
  if (!registered) {
    return {
      ...appBehaviorState(),
      ok: false,
      error: 'Ctrl+Shift+O 注册失败，可能已被其它程序占用',
    }
  }
  return { ...appBehaviorState(), ok: true }
})

/**
 * 复制图片到系统剪贴板（对话内右键「复制图片」调用）。
 *
 * http(s) 图片只传地址，由主进程用 net.fetch 下载：打包后页面跑在 file:// 下，
 * 渲染层直接 fetch 远端附件会被 CORS 拦截（Failed to fetch），图片本身能
 * 显示（<img> 不受 CORS 限制）但拿不到字节。file:// 本地图同理走主进程
 * 读文件。data:/blob: 没有跨域问题，渲染层 fetch 成 ArrayBuffer 后再
 * 传进来（旧调用方式同样兼容）。
 */
/**
 * nativeImage 只解 PNG/JPEG 等少数格式，WebP/AVIF 会解出空图（对话里
 * 生成图和素材图大量是 WebP，复制时报「图片数据无效」就是这个原因）。
 * 兜底用隐藏窗口的 Chromium 解码：img.decode 后画到 canvas 转 PNG
 * dataURL，再交给 nativeImage 写剪贴板。不引入图片库依赖，解码能力
 * 与页面里 <img> 能显示的格式一致。动图只取首帧，剪贴板本来也是静态图。
 */
function sniffImageMime(buffer: Buffer): string {
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp'
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12)
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'mif1') return 'image/heic'
  }
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png'
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg'
  if (buffer.length >= 6 && buffer.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  if (buffer.length >= 2 && buffer.toString('ascii', 0, 2) === 'BM') return 'image/bmp'
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 512)).trimStart()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml'
  return 'application/octet-stream'
}

async function decodeImageWithChromium(buffer: Buffer) {
  const dataUrl = `data:${sniffImageMime(buffer)};base64,${buffer.toString('base64')}`
  const decodeWindow = new BrowserWindow({
    show: false,
    width: 1,
    height: 1,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  try {
    await decodeWindow.loadURL('about:blank')
    const pngDataUrl = await Promise.race([
      decodeWindow.webContents.executeJavaScript(
        `(async () => {
          const img = new Image()
          img.src = ${JSON.stringify(dataUrl)}
          await img.decode()
          const width = img.naturalWidth
          const height = img.naturalHeight
          if (!width || !height) return null
          const maxSide = 8192
          const scale = Math.min(1, maxSide / Math.max(width, height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(width * scale))
          canvas.height = Math.max(1, Math.round(height * scale))
          const ctx = canvas.getContext('2d')
          if (!ctx) return null
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          return canvas.toDataURL('image/png')
        })()`,
        true,
      ) as Promise<unknown>,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 15000)),
    ])
    if (typeof pngDataUrl !== 'string' || !pngDataUrl.startsWith('data:image/png')) {
      return null
    }
    const image = nativeImage.createFromDataURL(pngDataUrl)
    return image.isEmpty() ? null : image
  } catch {
    return null
  } finally {
    if (!decodeWindow.isDestroyed()) decodeWindow.destroy()
  }
}

ipcMain.handle('clipboard:write-image', async (_event, payload: unknown) => {
  try {
    let buffer: Buffer
    if (typeof payload === 'string') {
      const url = payload.trim()
      if (/^file:\/\//i.test(url)) {
        buffer = await fs.readFile(fileURLToPath(url))
      } else if (/^https?:\/\//i.test(url)) {
        const response = await net.fetch(url)
        if (!response.ok) {
          return { ok: false, error: `图片下载失败（HTTP ${response.status}）` }
        }
        buffer = Buffer.from(await response.arrayBuffer())
      } else {
        return { ok: false, error: '图片地址无效' }
      }
    } else if (payload instanceof ArrayBuffer || ArrayBuffer.isView(payload)) {
      buffer = Buffer.from(payload as ArrayBuffer)
    } else {
      return { ok: false, error: '图片数据无效' }
    }

    if (buffer.length === 0) return { ok: false, error: '图片数据无效' }
    if (buffer.length > 32 * 1024 * 1024) {
      return { ok: false, error: '图片过大，无法复制' }
    }
    let image = nativeImage.createFromBuffer(buffer)
    if (image.isEmpty()) {
      // WebP/AVIF 等 nativeImage 解不了的格式走 Chromium 转 PNG 再写。
      const decoded = await decodeImageWithChromium(buffer)
      if (!decoded) return { ok: false, error: '图片数据无效' }
      image = decoded
    }
    clipboard.writeImage(image)
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

/**
 * 当前进程是否以管理员身份运行。
 * Windows 下用 .NET 的 WindowsPrincipal 判断，比 net session 更可靠。
 */
async function isProcessElevated(): Promise<boolean> {
  if (process.platform !== 'win32') return false
  try {
    const output = await new Promise<string>((resolve, reject) => {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
        ],
        { windowsHide: true, timeout: 8_000, encoding: 'utf8' },
        (error, stdout) => {
          if (error) reject(error)
          else resolve(String(stdout ?? ''))
        },
      )
    })
    return /true/i.test(output)
  } catch {
    return false
  }
}

/** 查询管理员模式状态（「电脑与权限」页用） */
ipcMain.handle('admin:status', async () => ({
  ok: true,
  supported: process.platform === 'win32',
  packaged: app.isPackaged,
  elevated: await isProcessElevated(),
}))

/**
 * 请求管理员权限并重启：设置页的「开启管理员模式」按钮调用。
 *
 * 先释放单实例锁，再通过 UAC 启动一个管理员的自己，成功后退出当前进程；
 * 用户在 UAC 里点「否」时重新拿回锁并返回错误，不影响正在运行的窗口。
 */
ipcMain.handle('admin:elevate', async (event) => {
  const denied = denyUntrustedSender(event, 'admin:elevate')
  if (denied) return denied
  if (process.platform !== 'win32') {
    return { ok: false, error: '管理员模式仅支持 Windows' }
  }
  if (await isProcessElevated()) {
    return { ok: true, elevated: true, already: true }
  }

  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
  const args = process.argv.slice(1)
  const argumentPart = args.length
    ? ` -ArgumentList @(${args.map(quote).join(',')})`
    : ''
  const script = `Start-Process -FilePath ${quote(process.execPath)}${argumentPart} -Verb RunAs`

  app.releaseSingleInstanceLock()
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true, timeout: 120_000, encoding: 'utf8' },
        (error, _stdout, stderr) => {
          if (error) {
            const detail = String(stderr ?? '').trim() || error.message
            reject(new Error(detail))
          } else {
            resolve()
          }
        },
      )
    })
  } catch (error) {
    // UAC 被拒绝：恢复单实例锁，当前窗口继续可用
    app.requestSingleInstanceLock()
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      error: /cancel|取消|1223/i.test(message)
        ? '已取消管理员授权'
        : `开启管理员模式失败：${message}`,
    }
  }

  setTimeout(() => app.quit(), 500)
  return { ok: true, started: true }
})


/** HTTP 缓存大小（字节），与 cache:clear 清理的是同一 defaultSession。 */
ipcMain.handle('cache:size', async (event) => {
  assertTrustedIpcSender(event, 'cache:size', APP_SETTINGS_ROLES)
  try {
    const bytes = await session.defaultSession.getCacheSize()
    return { bytes }
  } catch (error) {
    return {
      bytes: 0,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.handle('cache:clear', async () => {
  try {
    await session.defaultSession.clearCache()
    await session.defaultSession.clearStorageData({
      storages: ['cachestorage', 'shadercache', 'serviceworkers'],
    })
    return { cleared: true }
  } catch (error) {
    return {
      cleared: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.handle('image:download', async (event, payload: { url?: string } = {}) => {
  const url = String(payload.url ?? '').trim()
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, error: '图片地址无效' }
  }

  try {
    const parsed = new URL(url)
    const extension = path.extname(parsed.pathname).slice(1).toLowerCase()
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']
    const suffix = allowedExtensions.includes(extension) ? extension : 'jpg'
    const remoteName = path.basename(parsed.pathname)
    const filename = (remoteName || `generated-image-${Date.now()}.${suffix}`).replace(
      /[<>:"/\\|?*\u0000-\u001f]/g,
      '_',
    )

    const options = {
      defaultPath: path.join(app.getPath('downloads'), filename),
      filters: [
        {
          name: '图片',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'],
        },
      ],
    }
    const owner = BrowserWindow.fromWebContents(event.sender)
    const result = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true }
    }

    const response = await net.fetch(url)
    if (!response.ok) {
      return { ok: false, error: `下载失败（HTTP ${response.status}）` }
    }

    await fs.writeFile(result.filePath, Buffer.from(await response.arrayBuffer()))
    return { ok: true, path: result.filePath }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.handle(
  'image:read-data-url',
  async (_event, payload: { url?: string } = {}) => {
    // 打包后页面跑在 file:// 下，渲染层直接 fetch 远端附件会被 CORS 拦截；
    // 参考图需要在渲染层转 dataURL，所以交给主进程用 net.fetch 读取。
    const url = String(payload.url ?? '').trim()
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, error: '图片地址无效' }
    }

    try {
      const response = await net.fetch(url)
      if (!response.ok) {
        return { ok: false, error: `图片加载失败（HTTP ${response.status}）` }
      }

      const contentType = (response.headers.get('content-type') || 'image/jpeg')
        .split(';')[0]
        .trim()
      if (!contentType.startsWith('image/')) {
        return { ok: false, error: '素材不是图片' }
      }

      const buffer = Buffer.from(await response.arrayBuffer())
      return {
        ok: true,
        dataUrl: `data:${contentType};base64,${buffer.toString('base64')}`,
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'window:view',
  (
    event,
    action:
      | 'reload'
      | 'forceReload'
      | 'toggleDevTools'
      | 'zoomIn'
      | 'zoomOut'
      | 'zoomReset'
      | 'toggleFullScreen',
  ) => {
    const contents = event.sender
    if (action === 'reload') contents.reload()
    else if (action === 'forceReload') contents.reloadIgnoringCache()
    else if (action === 'toggleDevTools') {
      // 生产包禁止打开 DevTools（渲染进程可读源码 / 绕过部分前端限制）。
      if (app.isPackaged) return false
      contents.toggleDevTools()
    }
    else if (action === 'zoomIn') {
      contents.setZoomLevel(contents.getZoomLevel() + 0.5)
    }
    else if (action === 'zoomOut') {
      contents.setZoomLevel(contents.getZoomLevel() - 0.5)
    }
    else if (action === 'zoomReset') contents.setZoomLevel(0)
    else if (action === 'toggleFullScreen') {
      const target = BrowserWindow.fromWebContents(contents)
      target?.setFullScreen(!target.isFullScreen())
    } else return false
    return true
  },
)

let lastOpenedDesktopFile: { path: string; openedAt: number } | null = null

async function rememberActiveDesktopFile(target: string): Promise<void> {
  try {
    const stat = await fs.stat(target)
    if (stat.isFile()) {
      lastOpenedDesktopFile = { path: target, openedAt: Date.now() }
    }
  } catch {
    // 目标不存在时保留上一次的有效文件。
  }
}

/** 打开文件时优先选择的扩展名：同一批候选里优先打开这些常见文档。 */
const OPENABLE_FILE_EXTENSIONS = [
  '.docx',
  '.doc',
  '.pdf',
  '.xlsx',
  '.xls',
  '.pptx',
  '.ppt',
  '.md',
  '.txt',
  '.rtf',
  '.csv',
  '.json',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.mp4',
  '.mp3',
]

function normalizeOpenableName(name: string): string {
  return name
    .replace(/\.[a-zA-Z0-9]{1,6}$/, '')
    .toLowerCase()
    .replace(/\s+/g, '')
}

/**
 * 允许用不完整的文件名打开文件。
 *
 * 模型经常把「测试.docx」写成「测试文档」，直接 shell.openPath 会返回
 * Failed to open path。这里先按原路径精确查找；找不到时在同一目录里按
 * 「完全同名 → 前缀 → 包含 → 反向包含」匹配，并优先常见文档扩展名。
 * 同分候选不止一个时返回候选名，让模型改用完整文件名，避免打开错文件。
 */
async function resolveExistingDesktopFile(
  target: string,
  action = '打开',
): Promise<string> {
  try {
    await fs.access(target)
    return target
  } catch {
    // 继续按同目录文件名模糊匹配
  }
  const dir = path.dirname(target)
  const key = normalizeOpenableName(path.basename(target))
  if (!key) throw new Error('路径不能为空')
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    throw new Error(
      `找不到要${action}的文件：${path.basename(target)}（目录 ${dir} 不存在或不可读；可先用 desktop_workspace_map 或 desktop_list_dir 确认真实路径）`,
    )
  }
  const matches = entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const base = normalizeOpenableName(entry.name)
      const preferred = OPENABLE_FILE_EXTENSIONS.includes(
        path.extname(entry.name).toLowerCase(),
      )
      let tier = 0
      if (base === key) tier = 4
      else if (base.startsWith(key)) tier = 3
      else if (base.includes(key)) tier = 2
      else if (base.length >= 2 && key.includes(base)) tier = 1
      return tier > 0 ? { name: entry.name, tier, preferred } : null
    })
    .filter(
      (item): item is { name: string; tier: number; preferred: boolean } =>
        item !== null,
    )
    .sort((a, b) => b.tier - a.tier || Number(b.preferred) - Number(a.preferred))
  if (matches.length === 0) {
    throw new Error(
      `找不到要${action}的文件：${path.basename(target)}（目录 ${dir} 已做同目录模糊匹配；可先用 desktop_search_files 搜索真实文件名）`,
    )
  }
  const topTier = matches[0].tier
  const sameTier = matches.filter((item) => item.tier === topTier)
  const preferredTier = sameTier.filter((item) => item.preferred)
  if (sameTier.length > 1 && preferredTier.length !== 1) {
    throw new Error(
      `匹配到多个文件，请改用完整文件名：${sameTier
        .slice(0, 6)
        .map((item) => item.name)
        .join('、')}`,
    )
  }
  const chosen = preferredTier[0] ?? sameTier[0]
  return path.join(dir, chosen.name)
}

/**
 * 安装目录：开发时为项目根目录，打包后为 exe 所在目录。
 * 与 soul/、skill/ 取的是同一个根，file/ 会和它们并排，
 * 不会被塞进打包后的 asar 里（asar 不可写）。
 */
function applicationInstallRoot(): string {
  return VITE_DEV_SERVER_URL
    ? process.env.APP_ROOT!
    : path.dirname(app.getPath('exe'))
}

/**
 * 模型创建文件的统一目录：<安装目录>/file/YYYYMMDD/（如 file/20260101/）。
 * 按本机当天分文件夹，落盘前先确保目录存在。
 */
async function ensureModelOutputDirectory(): Promise<string> {
  const directory = modelOutputDirectory(applicationInstallRoot())
  await fs.mkdir(directory, { recursive: true })
  return directory
}

/**
 * 模型生成图片的统一目录：<安装目录>/images/YYYYMMDD/。
 * 与 file/YYYYMMDD 同级，按本机当天分文件夹，落盘前先确保目录存在。
 */
async function ensureModelImageDirectory(): Promise<string> {
  const directory = modelImageDirectory(applicationInstallRoot())
  await fs.mkdir(directory, { recursive: true })
  return directory
}

/**
 * 模型新建文件使用日期目录；只有修改已存在的绝对路径文件，或 Skill 自身工作区，
 * 才保留原位置。绝对目录、下载目录等都不能成为模型新建文件的目标。
 */
async function resolveModelCreatedFilePath(
  requestedPath: string,
  outputDir: string,
  resolveWritablePath: (input: unknown, defaultRoot?: string) => Promise<string>,
  allowedCDriveRoots: string[],
): Promise<string> {
  const raw = requestedPath.trim()
  const absolutePath = path.isAbsolute(raw) ? path.normalize(raw) : ''
  if (absolutePath) {
    const [stat, parentStat, workspaceRoot] = await Promise.all([
      fs.stat(absolutePath).catch(() => null),
      fs.stat(path.dirname(absolutePath)).catch(() => null),
      desktopWorkspaceRoot(process.env, allowedCDriveRoots),
    ])
    const skillRoot = path.join(workspaceRoot, '0i0-skills')
    /*
     * 目标目录已经存在时，允许按原路径写入（包括新建文件）。
     *
     * 以前只放行「文件已存在」，于是模型想改项目源码时永远落不进原位置：
     * 它给 H:\0i0\0i0Laravel\app\VirtualLife\ContextBuilder.php，结果被改写到
     * 安装目录的 file/YYYYMMDD/ 下，项目文件根本没动。模型发现写入"成功"但
     * 内容没变，只好改用 terminal_exec 写 python 脚本去打补丁，机器上没装
     * python 就又失败一次——一整个回合耗在绕路上。
     *
     * 仍然保留沙箱语义：只要求父目录存在（说明这是一处真实存在的目录，不是
     * 模型随手编的路径），文件本身可以新建。Skill 工作区继续无条件放行。
     */
    if (
      stat?.isFile() ||
      isPathInside(absolutePath, skillRoot) ||
      (parentStat?.isDirectory() === true && stat === null)
    ) {
      return resolveWritablePath(absolutePath)
    }
  }

  let relative = raw.replace(/\\/g, '/')
  if (/^(?:[a-zA-Z]:\/|\/\/|\/)/.test(relative)) {
    relative = path.posix.basename(relative)
  } else {
    relative = relative.replace(
      /^(?:(?:桌面|desktop|file\/\d{8})\/)+/i,
      '',
    )
  }
  relative = relative.replace(/^\/+/, '')
  const segments = relative.split('/').filter(Boolean)
  if (segments.includes('..')) {
    relative = path.posix.basename(relative)
  }

  const target = path.resolve(outputDir, relative)
  const fromOutput = path.relative(outputDir, target)
  if (
    fromOutput.startsWith('..') ||
    path.isAbsolute(fromOutput)
  ) {
    return path.join(outputDir, path.basename(relative))
  }
  return target
}

ipcMain.handle('desktop:tool', async (event, name: string, args: Record<string, any> = {}) => {
  const denied = denyUntrustedSender(event, 'desktop:tool')
  if (denied) return denied
  try {
    const allowedCDriveRoots = [
      app.getPath('desktop'),
      app.getPath('pictures'),
      app.getPath('documents'),
      app.getPath('downloads'),
      app.getPath('videos'),
      app.getPath('music'),
    ]
    const resolveAllowedPath = (input: unknown) =>
      resolveDesktopPath(input, process.env, {
        allowedCDriveRoots,
        defaultRoot: app.getPath('desktop'),
      })
    // 写操作（落盘 / 启动可执行程序 / 建目录）走敏感目录黑名单。
    // 默认根目录仍是桌面（desktop_open_path 等依赖它）；只有写文件的
    // 调用方会显式传入模型产出目录，把相对路径收进 file/YYYYMMDD/。
    const resolveWritablePath = (input: unknown, defaultRoot?: string) =>
      resolveDesktopPath(input, process.env, {
        allowedCDriveRoots,
        defaultRoot: defaultRoot?.trim() || app.getPath('desktop'),
        forWrite: true,
      })

    if (name === 'desktop_recent_changes') {
      /*
       * 脚本类工具不会回报自己写了什么，这里按修改时间回扫一遍常见目录，
       * 让前端能列出「这一轮改了哪些文件」。时间窗由调用方给。
       */
      const since = Number(args.since ?? 0) || 0
      const roots = [
        app.getPath('desktop'),
        app.getPath('documents'),
        app.getPath('downloads'),
      ].filter(Boolean)
      const { collectRecentChanges } = await import('./recent-changes')
      return { ok: true, files: await collectRecentChanges(roots, since, 40) }
    }

    if (name === 'desktop_list_roots') {
      return {
        ok: true,
        data: { drives: await availableDesktopDrives(allowedCDriveRoots) },
      }
    }

    if (name === 'desktop_active_file') {
      if (!lastOpenedDesktopFile) {
        return { ok: true, data: null }
      }
      const target = lastOpenedDesktopFile.path
      try {
        const stat = await fs.stat(target)
        return {
          ok: true,
          data: {
            path: target,
            name: path.basename(target),
            size: stat.size,
            modified_at: stat.mtime.toISOString(),
            opened_at: new Date(lastOpenedDesktopFile.openedAt).toISOString(),
            exists: true,
          },
        }
      } catch {
        return {
          ok: true,
          data: {
            path: target,
            name: path.basename(target),
            opened_at: new Date(lastOpenedDesktopFile.openedAt).toISOString(),
            exists: false,
          },
        }
      }
    }

    // 工作区地图：模型查文件前先照这张清单定位，不必一层层 desktop_list_dir 去猜。
    if (name === 'desktop_workspace_map') {
      const { buildWorkspaceMap } = await import('./workspace-map')
      return { ok: true, data: await buildWorkspaceMap() }
    }

    if (name === 'desktop_system_info') {
      return {
        ok: true,
        data: {
          platform: os.platform(),
          release: os.release(),
          arch: os.arch(),
          cpu: os.cpus()[0]?.model ?? '',
          totalMemoryBytes: os.totalmem(),
          freeMemoryBytes: os.freemem(),
          uptimeSeconds: os.uptime(),
          // 模型产出目录：写文件在 file/YYYYMMDD/，生成的图片在 images/YYYYMMDD/。
          // 模型需要回头找自己生成过的图片时，从这里拿到安装目录再按日期拼。
          installation_root: applicationInstallRoot(),
          images_root: path.join(applicationInstallRoot(), 'images'),
          images_dir: modelImageDirectory(applicationInstallRoot()),
          files_dir: modelOutputDirectory(applicationInstallRoot()),
        },
      }
    }

    if (name === 'desktop_now_playing') {
      const media = await readCurrentMedia()
      return { ok: true, data: media }
    }

    if (name === 'desktop_system_status') {
      return { ok: true, data: await readSystemStatus() }
    }

    if (name === 'desktop_running_apps') {
      return { ok: true, data: await readRunningApps() }
    }

    if (name === 'desktop_installed_apps') {
      return {
        ok: true,
        data: await readInstalledApps(
          String(args.query ?? ''),
          Number(args.max_results ?? 100),
        ),
      }
    }

    if (name === 'run_as_admin') {
      const result = await runAsAdmin(
        String(args.command ?? ''),
        args.cwd ? String(args.cwd) : undefined,
      )
      return {
        ok: result.ok,
        ...(result.error ? { error: result.error } : {}),
        data: {
          exit_code: result.exitCode,
          stdout: result.stdout ?? '',
          stderr: result.stderr ?? '',
        },
      }
    }

    if (name === 'desktop_get_skill_workspace') {
      const skillName = String(args.skill_name ?? 'skill')
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .replace(/-+/g, '-')
      const root = await desktopWorkspaceRoot(process.env, allowedCDriveRoots)
      const workspace = path.join(root, '0i0-skills', skillName)
      await assertResolvedDesktopPathAllowed(
        workspace,
        allowedCDriveRoots,
        true,
      )
      await fs.mkdir(path.join(workspace, 'exes'), { recursive: true })
      return { ok: true, data: { path: workspace } }
    }

    if (name === 'desktop_read_file') {
      const requested = await resolveAllowedPath(args.path)
      const target = await resolveExistingDesktopFile(requested, '读取')
      await rememberActiveDesktopFile(target)
      const stat = await fs.stat(target)
      if (!stat.isFile()) {
        return {
          ok: false,
          error: `目标不是文件：${path.basename(target)} 是目录；请改用 desktop_list_dir 查看目录里的文件。`,
        }
      }
      // 图片不能按文本读：直接读成 data URL 交给渲染层，由它作为多模态
      // 图片随工具结果回传，模型才真正「看见」这张图。
      const imageMime = desktopImageMime(target)
      if (imageMime) {
        if (stat.size > MAX_INLINE_IMAGE_BYTES) {
          return {
            ok: false,
            error: `图片过大（${Math.round(stat.size / 1024 / 1024)}MB），超过 ${MAX_INLINE_IMAGE_BYTES / 1024 / 1024}MB 无法直接读取；请先用脚本压缩后再读。`,
          }
        }
        const buffer = await fs.readFile(target)
        return {
          ok: true,
          data: {
            path: target,
            format: 'image',
            mime: imageMime,
            bytes: buffer.length,
            data_url: `data:${imageMime};base64,${buffer.toString('base64')}`,
          },
        }
      }
      const document = await readLocalDocument(target)
      return { ok: true, data: { path: target, ...document } }
    }

    if (name === 'desktop_write_file') {
      const content = String(args.content ?? '')
      const requestedPath = String(args.path ?? '').trim()
      // 模型新建的文件统一落到 <安装目录>/file/YYYYMMDD/。
      // 已存在的绝对路径仍可更新；Skill 工作区保留自身位置，确保内部执行程序可用。
      const outputDir = await ensureModelOutputDirectory()
      let target = await resolveModelCreatedFilePath(
        requestedPath,
        outputDir,
        resolveWritablePath,
        allowedCDriveRoots,
      )
      const targetStat = await fs.stat(target).catch(() => null)
      const inferredExtension = /^\s*<!doctype html|^\s*<html[\s>]/i.test(content)
        ? '.html'
        : /^\s*[\[{]/.test(content)
          ? '.json'
          : /^\s*#{1,6}\s/m.test(content)
            ? '.md'
            : '.txt'
      if (targetStat?.isDirectory() || /[\\/]$/.test(requestedPath)) {
        const now = new Date()
        const stamp = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, '0'),
          String(now.getDate()).padStart(2, '0'),
          '-',
          String(now.getHours()).padStart(2, '0'),
          String(now.getMinutes()).padStart(2, '0'),
          String(now.getSeconds()).padStart(2, '0'),
        ].join('')
        target = path.join(target, `0i0-${stamp}${inferredExtension}`)
      } else if (
        path.extname(target) === '' &&
        !path.basename(target).startsWith('.')
      ) {
        target += inferredExtension
      }
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, content, 'utf8')
      await rememberActiveDesktopFile(target)
      return { ok: true, data: { path: target } }
    }

    if (name === 'desktop_list_dir') {
      const target = await resolveAllowedPath(args.path)
      const entries = await fs.readdir(target, { withFileTypes: true })
      return {
        ok: true,
        data: entries.map((entry) => ({
          name: entry.name,
          type: entry.isDirectory() ? 'directory' : 'file',
        })),
      }
    }

    if (name === 'desktop_search_files') {
      const query = String(args.query ?? '').trim()
      const explicitPath = String(args.path ?? '').trim()
      let roots: string[]
      if (explicitPath) {
        roots = [await resolveAllowedPath(explicitPath)]
      } else {
        const drives = await availableDesktopDrives(allowedCDriveRoots)
        roots = [
          // C 盘从用户主目录开始搜索，覆盖桌面/文档/项目等所有用户文件；
          // 路径不再做产品级白名单/黑名单，能否读写由 Windows 用户权限与 ACL 决定。
          app.getPath('home'),
          ...drives
            .filter((drive) => drive.drive !== 'C:')
            .map((drive) => drive.path),
        ]
      }
      const extensions = Array.isArray(args.extensions)
        ? args.extensions.map((item: unknown) => String(item))
        : []
      return {
        ok: true,
        data: await searchDesktopFiles({
          roots,
          query,
          extensions,
          maxResults: Number(args.max_results ?? 80),
          maxDepth: Number(args.max_depth ?? 7),
        }),
      }
    }

    if (name === 'desktop_open_path') {
      // 打开文件会启动外部程序（例如 notepad / 系统关联），按写级别校验：
      // 不允许从系统目录、开机启动目录或浏览器配置目录里启动目标。
      const requested = await resolveWritablePath(args.path)
      const target = await resolveExistingDesktopFile(requested, '打开')
      const opened = await openDesktopTarget(target)
      await rememberActiveDesktopFile(target)
      return { ok: true, data: opened }
    }

    if (name === 'desktop_parse_document') {
      const requested = await resolveAllowedPath(args.path)
      const target = await resolveExistingDesktopFile(requested, '解析')
      const document = await readLocalDocument(target)
      await rememberActiveDesktopFile(target)
      return { ok: true, data: { path: target, ...document } }
    }

    return { ok: false, error: `不支持的桌面工具：${name}` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})

const activeTerminalProcesses = new Set<ChildProcess>()

/**
 * 导出文件名清洗：只保留 basename，禁止路径分隔符与相对路径技巧。
 */
function sanitizeExportFileName(value: unknown): string {
  const raw = String(value ?? '').trim()
  // 两种分隔符都按路径处理（渲染层可能来自 Windows 之外的提示词）。
  const base = path.basename(raw.replace(/\\/g, '/')).trim()
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  if (!cleaned || cleaned === '_') return `export-${Date.now()}.sql`
  return cleaned
}

/**
 * 数据库导出落盘：把后端生成的导出内容写到模型产出目录。
 *
 * 目录固定为 <安装目录>/file/YYYYMMDD/；渲染层传入的 directory 一律忽略，
 * 避免模型/页面把任意内容写进系统目录或凭据目录。真正的下载件显式传
 * destination=downloads，仍保存到系统下载目录；模型生成的图片传
 * destination=images + url，由主进程直接抓取后落到 <安装目录>/images/YYYYMMDD/。
 */
ipcMain.handle(
  'data-export:save',
  async (
    event,
    payload: {
      fileName?: string
      base64?: string
      /** 图片直链：主进程自己抓取，避免渲染层受 CORS 限制拿不到字节 */
      url?: string
      directory?: string
      destination?: 'created' | 'images' | 'downloads'
    } = {},
  ) => {
    const denied = denyUntrustedSender(event, 'data-export:save')
    if (denied) return denied
    try {
      const base64 = String(payload.base64 ?? '')
      const url = String(payload.url ?? '').trim()
      if (!base64 && !/^https?:\/\//i.test(url)) {
        return { ok: false, error: '导出内容为空' }
      }

      const fileName = sanitizeExportFileName(payload.fileName)
      const destination = payload.destination === 'downloads'
        ? 'downloads'
        : payload.destination === 'images'
          ? 'images'
          : 'created'
      const directory = destination === 'downloads'
        ? app.getPath('downloads')
        : destination === 'images'
          ? await ensureModelImageDirectory()
          : await ensureModelOutputDirectory()
      await fs.mkdir(directory, { recursive: true })

      const extension = path.extname(fileName)
      const stem = path.basename(fileName, extension)
      let target = path.join(directory, fileName)
      for (let index = 1; index < 1000; index += 1) {
        try {
          await fs.access(target)
          target = path.join(directory, `${stem}(${index})${extension}`)
        } catch {
          break
        }
      }

      let buffer: Buffer
      if (base64) {
        buffer = Buffer.from(base64, 'base64')
      } else {
        const response = await net.fetch(url)
        if (!response.ok) {
          return { ok: false, error: `图片下载失败（HTTP ${response.status}）` }
        }
        buffer = Buffer.from(await response.arrayBuffer())
      }
      if (buffer.length === 0) return { ok: false, error: '内容为空' }

      await fs.writeFile(target, buffer)
      return { ok: true, path: target, dir: directory, bytes: buffer.length }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

// IPC 名沿用 downloads-directory 以兼容旧渲染层，返回系统下载目录。
ipcMain.handle('data-export:downloads-directory', async () => ({
  ok: true,
  path: app.getPath('downloads'),
}))

// 退出登录时清掉侧边浏览器的持久分区（Cookie / 存储），避免换账号继承上一个账号的会话
ipcMain.handle('browser:clear-session', async (event) => {
  const denied = denyUntrustedSender(event, 'browser:clear-session')
  if (denied) return denied
  try {
    await session.fromPartition('persist:browser-sidebar').clearStorageData()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})

/** 本地通用脚本执行：脚本在当天模型产出目录里运行，产物直接留在该目录。 */
ipcMain.handle(
  'task:run-script',
  async (
    event,
    payload: { runtime?: string; code?: string; timeout?: number } = {},
  ) => {
    const denied = denyUntrustedSender(event, 'task:run-script')
    if (denied) return denied
    const runtime = String(payload.runtime ?? 'node').toLowerCase()
    const code = String(payload.code ?? '')
    if (!code.trim()) return { ok: false, error: '脚本内容为空' }

    const timeoutSeconds = Math.min(
      Math.max(Number(payload.timeout) || 120, 5),
      300,
    )
    const workDir = path.join(
      app.getPath('temp'),
      '0i0-tasks',
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    )

    try {
      await fs.mkdir(workDir, { recursive: true })
      const outputDir = await ensureModelOutputDirectory()
      const snapshotOutput = async (): Promise<Map<string, number>> => {
        const snapshot = new Map<string, number>()
        let count = 0
        const walk = async (directory: string, relative = ''): Promise<void> => {
          if (count >= 500) return
          const entries = await fs
            .readdir(directory, { withFileTypes: true })
            .catch(() => [])
          for (const entry of entries) {
            if (count >= 500) break
            const childRelative = path.join(relative, entry.name)
            if (entry.isDirectory()) {
              await walk(path.join(directory, entry.name), childRelative)
              continue
            }
            if (!entry.isFile()) continue
            const stat = await fs
              .stat(path.join(directory, entry.name))
              .catch(() => null)
            if (!stat) continue
            snapshot.set(childRelative, stat.mtimeMs)
            count += 1
          }
        }
        await walk(outputDir)
        return snapshot
      }
      const before = await snapshotOutput()

      const scripts: Record<string, { file: string; command: string; args: string[] }> = {
        node: { file: 'script.cjs', command: process.execPath, args: [] },
        php: { file: 'script.php', command: 'php', args: [] },
        python: { file: 'script.py', command: 'python', args: [] },
        powershell: { file: 'script.ps1', command: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'] },
      }
      const spec = scripts[runtime]
      if (!spec) return { ok: false, error: `不支持的运行时：${runtime}` }

      const scriptPath = path.join(workDir, spec.file)
      if (runtime === 'powershell') {
        /*
         * Windows PowerShell 5.1 读取无 BOM 的 .ps1 时按系统 ANSI 代码页解释：
         * 模型生成的脚本里只要有中文（注释、字符串、路径），就会乱码并在
         * 解析阶段直接报错，执行记录里表现为一串「????」加语法错误。
         * 写 UTF-8 BOM 让 PS 按 UTF-8 读；再把控制台输出编码固定为 UTF-8，
         * 否则 stdout/stderr 的中文回到 Node 侧又是一串乱码。
         */
        const prologue =
          '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n' +
          '$OutputEncoding = [System.Text.Encoding]::UTF8\n'
        await fs.writeFile(scriptPath, `\uFEFF${prologue}${code}`, 'utf8')
      } else {
        await fs.writeFile(scriptPath, code, 'utf8')
      }

      const args =
        runtime === 'powershell' ? [...spec.args, scriptPath] : [scriptPath]
      const env = {
        ...process.env,
        TASK_DIR: outputDir,
        MODEL_OUTPUT_DIR: outputDir,
        ELECTRON_RUN_AS_NODE: runtime === 'node' ? '1' : process.env.ELECTRON_RUN_AS_NODE,
      }

      const outcome = await new Promise<{ code: number; stdout: string; stderr: string }>(
        (resolve) => {
          const child = spawn(spec.command, args, { cwd: outputDir, env, windowsHide: true })
          let stdout = ''
          let stderr = ''
          let settled = false
          const timer = setTimeout(() => {
            if (!settled) {
              child.kill()
              stderr += `\n[超时] 超过 ${timeoutSeconds} 秒已终止`
            }
          }, timeoutSeconds * 1000)
          child.stdout?.on('data', (chunk) => {
            if (stdout.length < 262144) stdout += String(chunk)
          })
          child.stderr?.on('data', (chunk) => {
            if (stderr.length < 262144) stderr += String(chunk)
          })
          child.on('error', (error) => {
            settled = true
            clearTimeout(timer)
            resolve({ code: -1, stdout, stderr: stderr + String(error.message) })
          })
          child.on('close', (exitCode) => {
            settled = true
            clearTimeout(timer)
            resolve({ code: exitCode ?? -1, stdout, stderr })
          })
        },
      )

      // 脚本的 cwd 与 TASK_DIR 都指向日期目录，只回报本轮新建或修改的文件。
      const after = await snapshotOutput()
      const files: Array<{ name: string; path: string; size: number }> = []
      for (const [relative, modifiedAt] of after) {
        const previous = before.get(relative)
        if (previous !== undefined && modifiedAt <= previous + 1) continue
        const target = path.join(outputDir, relative)
        const stat = await fs.stat(target).catch(() => null)
        if (!stat?.isFile()) continue
        files.push({ name: relative, path: target, size: stat.size })
        if (files.length >= 100) break
      }

      return {
        ok: outcome.code === 0,
        exit_code: outcome.code,
        stdout: outcome.stdout,
        stderr: outcome.stderr,
        output_directory: outputDir,
        files,
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)


function localSkillBaseRoot(): string {
  return VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT!, 'skill')
    : path.join(path.dirname(app.getPath('exe')), 'skill')
}

function normalizeSkillUserUid(value: unknown): string {
  const uid = String(value ?? '').trim().normalize('NFKC')
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(uid)) {
    throw new Error('缺少或无效的用户 UID，无法访问本地技能目录')
  }
  return uid
}

function localSkillRoot(userUid: unknown): string {
  const uid = normalizeSkillUserUid(userUid)
  return path.join(localSkillBaseRoot(), `uid-${uid}`)
}

async function ensureLocalSkillRoot(userUid: unknown): Promise<string> {
  const uid = normalizeSkillUserUid(userUid)
  const root = localSkillRoot(uid)
  const legacyRoot = path.join(localSkillBaseRoot(), 'users', uid)
  const rootExists = await fs.stat(root).then((stat) => stat.isDirectory()).catch(() => false)
  const legacyExists = await fs
    .stat(legacyRoot)
    .then((stat) => stat.isDirectory())
    .catch(() => false)

  // 兼容上一版短暂的 skill/users/<uid> 结构。只迁移当前 UID 自己的目录。
  if (!rootExists && legacyExists) {
    try {
      await fs.rename(legacyRoot, root)
    } catch {
      await fs.cp(legacyRoot, root, { recursive: true, force: false })
    }
  }
  await fs.mkdir(root, { recursive: true })
  return root
}

const skillRegistries = new Map<string, SkillRegistry>()
const skillRegistryStarting = new Map<string, Promise<SkillRegistrySnapshot>>()

function broadcastSkillRegistryChange(
  ownerUid: string,
  change: SkillRegistryChange,
): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('skill-registry:changed', {
        ...change,
        ownerUid,
      })
    }
  }
}

function startSkillRegistry(userUid: unknown): Promise<SkillRegistrySnapshot> {
  const uid = normalizeSkillUserUid(userUid)
  const existing = skillRegistryStarting.get(uid)
  if (existing) return existing

  let registry = skillRegistries.get(uid)
  const starting = ensureLocalSkillRoot(uid).then(async (root) => {
    if (!registry) {
      registry = new SkillRegistry(root, uid)
      skillRegistries.set(uid, registry)
    }
    return registry.start((change) =>
      broadcastSkillRegistryChange(uid, change),
    )
  })
  skillRegistryStarting.set(uid, starting)
  return starting
}

function localSoulRoot(): string {
  return VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT!, 'soul')
    : path.join(path.dirname(app.getPath('exe')), 'soul')
}

function legacyAgentRoot(): string {
  return VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT!, 'agent')
    : path.join(path.dirname(app.getPath('exe')), 'agent')
}

ipcMain.handle('soul:get-root', async () => {
  return { ok: true, data: { path: localSoulRoot() } }
})

/** 读本地 SOUL.md：agent 修改自己的设定时先读现状 */
ipcMain.handle('soul:read', async (_, agentName: string) => {
  try {
    const snapshot = await loadSoul(localSoulRoot(), String(agentName ?? ''))
    return { ok: true, content: snapshot.content, path: snapshot.soulPath }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})

/**
 * 写本地 SOUL.md：只落在用户这台机器上，不碰服务器的角色设定。
 * 落盘前用系统凭据加密（safeStorage），旧文件由 saveSoul 备份成 SOUL.enc.bak。
 */
ipcMain.handle(
  'soul:write',
  async (event, payload: { agentName?: string; content?: string } = {}) => {
    const denied = denyUntrustedSender(event, 'soul:write')
    if (denied) return denied
    try {
      const agentName = String(payload.agentName ?? '').trim()
      const content = String(payload.content ?? '')
      if (!agentName) return { ok: false, error: '缺少 agent 名称' }
      if (!content.trim()) return { ok: false, error: '内容为空' }
      if (Buffer.byteLength(content, 'utf8') > 12000) {
        return { ok: false, error: '本地设定超过 12000 字节上限' }
      }

      const root = localSoulRoot()
      const snapshot = await saveSoul(root, agentName, content)
      return {
        ok: true,
        path: snapshot.soulPath,
        bytes: Buffer.byteLength(content, 'utf8'),
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  },
)

ipcMain.handle('soul:open-root', async () => {
  await fs.mkdir(localSoulRoot(), { recursive: true })
  const error = await shell.openPath(localSoulRoot())
  return error
    ? { ok: false, error }
    : { ok: true, data: { path: localSoulRoot() } }
})

ipcMain.handle('memory:load-agent', async (_, agentName: string) => {
  return loadSoul(localSoulRoot(), agentName, legacyAgentRoot())
})

ipcMain.handle('memory:list-agents', async () => {
  return listSouls(localSoulRoot())
})

/**
 * 预压缩 checkpoint：SOUL.md 覆写前把原始素材落到 userData/checkpoints/。
 * 失败静默（checkpoint 是兜底，不能阻塞提炼链路）。
 */
ipcMain.handle('checkpoint:save', async (_, key: string, data: unknown) => {
  try {
    const safeKey = String(key ?? '')
      .replace(/[^\p{L}\p{N}:_-]/gu, '_')
      .slice(0, 120)
    const dir = path.join(app.getPath('userData'), 'checkpoints')
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(
      path.join(dir, `${safeKey}.json`),
      JSON.stringify(data, null, 2),
      'utf8',
    )
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})

ipcMain.handle('checkpoint:load', async (_, key: string) => {
  try {
    const safeKey = String(key ?? '')
      .replace(/[^\p{L}\p{N}:_-]/gu, '_')
      .slice(0, 120)
    const file = path.join(app.getPath('userData'), 'checkpoints', `${safeKey}.json`)
    const content = await fs.readFile(file, 'utf8')
    return { ok: true, content }
  } catch {
    return { ok: false, content: null }
  }
})

ipcMain.handle('checkpoint:clear', async (_, key: string) => {
  try {
    const safeKey = String(key ?? '')
      .replace(/[^\p{L}\p{N}:_-]/gu, '_')
      .slice(0, 120)
    const file = path.join(app.getPath('userData'), 'checkpoints', `${safeKey}.json`)
    await fs.rm(file, { force: true })
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
})

ipcMain.handle(
  'memory:save-agent-soul',
  async (event, agentName: string, content: string) => {
    const denied = denyUntrustedSender(event, 'memory:save-agent-soul')
    if (denied) return denied
    return saveSoul(localSoulRoot(), agentName, content)
  },
)

ipcMain.handle('skill:get-root', async (_, userUid: string) => {
  try {
    const root = await ensureLocalSkillRoot(userUid)
    return { ok: true, data: { path: root } }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.on('client-chat-timing', (_event, payload: unknown) => {
  try {
    appendDiag(`client-chat-timing ${JSON.stringify(payload)}`)
  } catch {
    appendDiag('client-chat-timing <unserializable>')
  }
})

ipcMain.handle('skill-registry:get', async (_, userUid: string) => {
  try {
    const snapshot = await startSkillRegistry(userUid)
    const uid = normalizeSkillUserUid(userUid)
    return { ok: true, data: skillRegistries.get(uid)?.getSnapshot() ?? snapshot }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.handle('skill-registry:refresh', async (_, userUid: string) => {
  try {
    await startSkillRegistry(userUid)
    const uid = normalizeSkillUserUid(userUid)
    return { ok: true, data: await skillRegistries.get(uid)!.refresh() }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
})

ipcMain.handle(
  'skill-registry:load',
  async (_, skillId: string, userUid: string) => {
    try {
      await startSkillRegistry(userUid)
      const uid = normalizeSkillUserUid(userUid)
      return {
        ok: true,
        data: await skillRegistries.get(uid)!.load(String(skillId ?? '')),
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'skill-registry:read-resource',
  async (_, skillId: string, relativePath: string, userUid: string) => {
    try {
      await startSkillRegistry(userUid)
      const uid = normalizeSkillUserUid(userUid)
      return {
        ok: true,
        data: await skillRegistries
          .get(uid)!
          .readResource(String(skillId ?? ''), String(relativePath ?? '')),
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'skill:save-local',
  async (event, payload: LocalSkillPayload, userUid: string) => {
    const denied = denyUntrustedSender(event, 'skill:save-local')
    if (denied) return denied
    try {
      const root = await ensureLocalSkillRoot(userUid)
      const saved = await writeLocalSkill(path.join(root, 'skills'), payload)
      return { ok: true, data: saved }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'skill:sync-system-plugins',
  async (event, plugins: SystemPluginSkillPayload[], userUid: string) => {
    const denied = denyUntrustedSender(event, 'skill:sync-system-plugins')
    if (denied) return denied
    try {
      appendDiag(`skill:sync-system-plugins start uid=${String(userUid)} count=${Array.isArray(plugins) ? plugins.length : 0}`)
      const uid = normalizeSkillUserUid(userUid)
      const root = await ensureLocalSkillRoot(uid)
      const result = await syncSystemPluginSkills(
        root,
        Array.isArray(plugins) ? plugins : [],
      )
      await startSkillRegistry(uid)
      const snapshot = await skillRegistries.get(uid)?.refresh()
      appendDiag(`skill:sync-system-plugins done written=${result.paths.length} removed=${result.removed.length}`)
      return {
        ok: true,
        data: {
          ...result,
          registry: snapshot,
        },
      }
    } catch (error) {
      appendDiag(`skill:sync-system-plugins error ${error instanceof Error ? error.message : String(error)}`)
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

/**
 * 执行技能目录里的脚本（Agent Skills 的 scripts/ 约定）。
 *
 * 只允许执行该技能目录内的相对路径；runtime 按扩展名推断，
 * 调用方也能显式指定。注入项需要宿主能力，这里默认不提供。
 */
ipcMain.handle(
  'skill:run',
  async (
    event,
    raw: {
      skillId?: number
      skillName?: string
      userUid?: string
      entrypoint?: string
      runtime?: SkillRuntime
      args?: unknown[]
      timeoutMs?: number
    },
  ) => {
    const denied = denyUntrustedSender(event, 'skill:run')
    if (denied) return denied
    try {
      appendDiag(
        `skill:run start skill=${String(raw?.skillName ?? raw?.skillId ?? '')} entry=${String(raw?.entrypoint ?? '')}`,
      )
      const entrypoint = String(raw?.entrypoint ?? '').trim()
      if (!entrypoint) {
        return { ok: false, error: '缺少 entrypoint' }
      }

      const userUid = normalizeSkillUserUid(raw?.userUid)
      const userRoot = await ensureLocalSkillRoot(userUid)
      const root = path.join(userRoot, 'skills')
      const dirs = await fs
        .readdir(root, { withFileTypes: true })
        .then((entries) =>
          entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
        )
        .catch(() => [] as string[])

      const id = Math.max(0, Math.trunc(Number(raw?.skillId) || 0))
      const slug = String(raw?.skillName ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')

      let directory = id
        ? dirs.find((name) => name.startsWith(`${id}-`))
        : undefined
      if (!directory && slug) {
        directory = dirs.find(
          (name) => name === slug || name.endsWith(`-${slug}`),
        )
      }
      if (!directory) {
        return {
          ok: false,
          error: '没有找到本地技能目录，请先在客户端安装该技能',
        }
      }

      const runtime: SkillRuntime =
        raw?.runtime ??
        (entrypoint.endsWith('.py')
          ? 'python'
          : entrypoint.endsWith('.ps1')
            ? 'powershell'
            : /\.(sh|bat|cmd)$/.test(entrypoint)
              ? 'shell'
              : 'node')

      const result = await runSkillScript({
        skillDir: path.join(root, directory),
        entrypoint,
        runtime,
        capabilities: [],
        args: Array.isArray(raw?.args) ? raw.args.map(String) : [],
        timeoutMs:
          Number(raw?.timeoutMs) > 0 ? Number(raw?.timeoutMs) : undefined,
        // 技能状态写到 userData，不要写进项目目录：
        // 开发模式下 Vite 监视项目目录，写文件会触发整页重载。
        extraEnv: {
          SKILL_NAME: directory,
          IDENTITY_STATE_DIR: path.join(
            app.getPath('userData'),
            'skill-state',
            userUid,
            directory,
          ),
        },
      })

      return { ok: result.ok, data: result }
    } catch (error) {
      appendDiag(
        `skill:run error ${error instanceof Error ? error.message : String(error)}`,
      )
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'skill:delete-local',
  async (event, skillId: number, userUid: string) => {
    const denied = denyUntrustedSender(event, 'skill:delete-local')
    if (denied) return denied
    try {
      const root = await ensureLocalSkillRoot(userUid)
      const removed = await deleteLocalSkill(path.join(root, 'skills'), skillId)
      return { ok: true, data: { removed } }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle(
  'skill:prune-local',
  async (event, keepSkillIds: number[], userUid: string) => {
    const denied = denyUntrustedSender(event, 'skill:prune-local')
    if (denied) return denied
    try {
      const root = await ensureLocalSkillRoot(userUid)
      const removed = await pruneLocalSkills(
        path.join(root, 'skills'),
        Array.isArray(keepSkillIds) ? keepSkillIds : [],
      )
      if (removed.length > 0) {
        appendDiag(`skill:prune-local removed=${removed.length}`)
        await skillRegistries.get(normalizeSkillUserUid(userUid))?.refresh()
      }
      return { ok: true, data: { removed } }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)
ipcMain.handle(
  'web:tool',
  async (event, name: string, args: Record<string, unknown> = {}) => {
    const denied = denyUntrustedSender(event, 'web:tool')
    if (denied) return denied
    try {
      appendDiag(`web:tool start ${name} ${JSON.stringify(args).slice(0, 200)}`)
      const result = (await runWebTool(name, args)) as {
        ok?: boolean
        error?: string
        data?: Record<string, unknown>
      }
      appendDiag(
        result?.ok
          ? `web:tool done ${name} mode=${String(result.data?.mode ?? '')} len=${String(result.data?.length ?? '')}`
          : `web:tool fail ${name} ${String(result?.error ?? '').slice(0, 300)}`,
      )
      return result
    } catch (error) {
      appendDiag(
        `web:tool error ${name} ${error instanceof Error ? error.message : String(error)}`,
      )
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  },
)

ipcMain.handle('terminal:cancel', async () => {
  const processes = [...activeTerminalProcesses]
  activeTerminalProcesses.clear()
  processes.forEach((child) => child.kill())
  return { ok: true, data: { cancelled: processes.length } }
})

/**
 * 终端查看允许覆盖用户内容，但不能借 shell 绕过文件工具的“系统目录不可访问”边界。
 * 环境变量写法也一并拦截，避免用 %SystemRoot% 等别名绕到系统目录。
 */
function blockedTerminalSystemRoot(command: string): string {
  const normalized = command
    .replace(/\\\\/g, '\\')
    .replace(/\//g, '\\')
    .toLowerCase()
  const roots = [
    process.env.SystemRoot || 'C:\\Windows',
    process.env.ProgramFiles || 'C:\\Program Files',
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    process.env.ProgramW6432 || '',
    process.env.ProgramData || 'C:\\ProgramData',
    'C:\\Recovery',
    'C:\\Boot',
    'C:\\System Volume Information',
    'C:\\$Recycle.Bin',
    'C:\\Windows.old',
  ]
    .map((value) => value.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase())
    .filter(Boolean)
  const aliases = [
    '%systemroot%',
    '%windir%',
    '%programfiles%',
    '%programfiles(x86)%',
    '%programw6432%',
    '%programdata%',
    '$env:systemroot',
    '$env:windir',
    '$env:programfiles',
    '$env:programfiles(x86)',
    '$env:programw6432',
    '$env:programdata',
  ]
  const matched = roots.find((root) => normalized.includes(root))
  if (matched) return matched
  return aliases.find((alias) => normalized.includes(alias)) ?? ''
}

ipcMain.handle(
  'external-browser:execute',
  async (
    event,
    action: string,
    args: Record<string, unknown> = {},
  ) => {
    const denied = denyUntrustedSender(event, 'external-browser:execute')
    if (denied) return denied
    return executeExternalBrowser(action, args)
  },
)

ipcMain.handle('terminal:tool', async (event, name: string, args: Record<string, any> = {}) => {
  const denied = denyUntrustedSender(event, 'terminal:tool')
  if (denied) return denied
  if (name !== 'terminal_exec') {
    return { ok: false, error: `不支持的终端工具：${name}` }
  }

  const command = String(args.command ?? '').trim()
  if (!command) return { ok: false, error: '命令不能为空' }
  const blockedRoot = blockedTerminalSystemRoot(command)
  if (blockedRoot) {
    return {
      ok: false,
      error: `系统目录不可访问：${blockedRoot}`,
    }
  }

  const cwd = args.cwd
    ? String(args.cwd)
    : VITE_DEV_SERVER_URL
      ? process.env.APP_ROOT!
      : path.dirname(app.getPath('exe'))

  if (args.cwd) {
    // 显式指定的工作目录也遵守「系统目录不可用」边界；默认应用目录不校验，
    // 否则打包后位于 AppData 的安装目录会被误拦。
    try {
      await assertResolvedDesktopPathAllowed(cwd)
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  try {
    const cwdStat = await fs.stat(cwd)
    if (!cwdStat.isDirectory()) {
      return {
        ok: false,
        error: `工作目录不是文件夹：${cwd}`,
      }
    }
  } catch {
    return {
      ok: false,
      error: `工作目录不存在：${cwd}`,
    }
  }

  const modelOutputDir = await ensureModelOutputDirectory()
  return new Promise((resolve) => {
    const invocation = buildTerminalInvocation(command)
    const child = execFile(
      invocation.executable,
      invocation.args,
      {
        cwd,
        timeout: 60_000,
        maxBuffer: 10 * 1024 * 1024,
        windowsHide: true,
        windowsVerbatimArguments:
          invocation.windowsVerbatimArguments,
        env: {
          ...buildTerminalEnvironment(process.env),
          TASK_DIR: modelOutputDir,
          MODEL_OUTPUT_DIR: modelOutputDir,
        },
      },
      (error: any, stdout, stderr) => {
        activeTerminalProcesses.delete(child)
        const stdoutText = String(stdout ?? '')
        let stderrText = String(stderr ?? '')

        /*
         * 模型经常把 Linux 习惯带进 cmd：ls / head / grep / cat 全都不是
         * cmd 内置命令。失败信息本身只有「不是内部或外部命令」，模型下一轮
         * 往往换个 Unix 命令继续试。这里直接把正确用法贴回去，省掉几轮试错。
         */
        if (
          /is not recognized as an internal or external command|不是内部或外部命令|CommandNotFoundException/i.test(
            `${stderrText}\n${stdoutText}`,
          )
        ) {
          stderrText +=
            '\n[0i0] 当前 shell 是 Windows cmd.exe，不支持 ls/cat/head/tail/grep/rm/cp/mv。' +
            '请改用 dir /b、type、findstr，或改用 powershell -NoProfile -Command "..."。'
        }

        if (error) {
          const exitCode =
            typeof error.code === 'number'
              ? error.code
              : typeof error.status === 'number'
                ? error.status
                : null

          /*
           * 命令确实跑完、只是退出码非 0，不能算工具「执行失败」。
           * 模型常用 for 循环批量检查多个目录，其中一个目录不是 git 仓库，
           * 末尾子命令返回 1，整条 cmd 就变成失败，前面几个仓库的正常输出
           * 在界面上反而被藏起来。这里把「已执行 + 退出码」原样交给模型判断。
           */
          if (exitCode !== null && !error.killed) {
            resolve({
              ok: true,
              data: {
                stdout: stdoutText,
                stderr: stderrText,
                exitCode,
                commandSucceeded: exitCode === 0,
                ...(exitCode === 0
                  ? {}
                  : {
                      hint: '命令已经执行，但退出码非 0。检查 stderr 后再判断是否成功，不要把这一步直接当成完成。',
                    }),
              },
            })
            return
          }

          resolve({
            ok: false,
            error: error.killed
              ? '命令执行超时或被取消，已终止'
              : error.message,
            data: {
              stdout: stdoutText,
              stderr: stderrText,
              exitCode: exitCode ?? 1,
            },
          })
          return
        }

        resolve({
          ok: true,
          data: {
            stdout: stdoutText,
            stderr: stderrText,
            exitCode: 0,
            commandSucceeded: true,
          },
        })
      },
    )
    activeTerminalProcesses.add(child)
    child.stdin?.end()
  })
})

ipcMain.handle(
  'window:edit',
  (
    event,
    action: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll',
  ) => {
    const contents = event.sender
    if (action === 'undo') contents.undo()
    else if (action === 'redo') contents.redo()
    else if (action === 'cut') contents.cut()
    else if (action === 'copy') contents.copy()
    else if (action === 'paste') contents.paste()
    else if (action === 'selectAll') contents.selectAll()
    else return false
    return true
  },
)


