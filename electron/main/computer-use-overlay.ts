import {
  app,
  BrowserWindow,
  globalShortcut,
  screen,
} from 'electron'
import { randomUUID } from 'node:crypto'

const overlayWidth = 352
const overlayHeight = 54
const overlayLingerMs = 250

interface OverlayState {
  id: string
  label: string
  canUseEscape: boolean
}

export interface ComputerUseSession {
  id: string
  label: string
  signal: AbortSignal
}

interface ActiveSession extends ComputerUseSession {
  controller: AbortController
}

let overlay: BrowserWindow | null = null
let activeSession: ActiveSession | null = null
let hideTimer: ReturnType<typeof setTimeout> | null = null
let escapeRegistered = false

function clearHideTimer(): void {
  if (!hideTimer) return
  clearTimeout(hideTimer)
  hideTimer = null
}

function unregisterEscape(): void {
  if (!escapeRegistered) return
  globalShortcut.unregister('Escape')
  escapeRegistered = false
}

function hideOverlay(): void {
  clearHideTimer()
  unregisterEscape()
  if (overlay && !overlay.isDestroyed()) overlay.hide()
}

function cancelActiveSession(): void {
  const session = activeSession
  activeSession = null
  if (session) session.controller.abort()
  hideOverlay()
  if (!session) return

  for (const window of BrowserWindow.getAllWindows()) {
    if (window === overlay || window.isDestroyed()) continue
    window.webContents.send('computer-use:stopped', {
      id: session.id,
      label: session.label,
    })
  }
}

function registerEscapeShortcut(): boolean {
  if (escapeRegistered) return true
  escapeRegistered = globalShortcut.register('Escape', cancelActiveSession)
  return escapeRegistered
}

function overlayHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"
  />
  <style>
    * { box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      overflow: hidden;
      background: transparent;
      user-select: none;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif;
    }
    .bar {
      width: 100%;
      height: 46px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 8px 0 14px;
      color: #f8fafc;
      background: rgba(25, 27, 33, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 15px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28), 0 2px 8px rgba(0, 0, 0, 0.22);
    }
    .status {
      position: relative;
      width: 9px;
      height: 9px;
      flex: 0 0 auto;
      border-radius: 50%;
      background: #61d6a5;
      box-shadow: 0 0 0 4px rgba(97, 214, 165, 0.13);
    }
    .status::after {
      content: "";
      position: absolute;
      inset: -5px;
      border: 1px solid rgba(97, 214, 165, 0.46);
      border-radius: 50%;
      animation: pulse 1.8s ease-out infinite;
    }
    .copy {
      min-width: 0;
      flex: 1;
      line-height: 1.15;
    }
    .title {
      display: block;
      overflow: hidden;
      font-size: 13px;
      font-weight: 650;
      letter-spacing: 0.01em;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hint {
      display: block;
      margin-top: 3px;
      overflow: hidden;
      color: rgba(226, 232, 240, 0.66);
      font-size: 10px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .shortcut {
      flex: 0 0 auto;
      padding: 5px 9px;
      color: rgba(226, 232, 240, 0.72);
      background: rgba(255, 255, 255, 0.09);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 8px;
      font-size: 11px;
      line-height: 1.2;
      white-space: nowrap;
    }
    @keyframes pulse {
      0% { opacity: 0.75; transform: scale(0.75); }
      70%, 100% { opacity: 0; transform: scale(1.35); }
    }
    @media (prefers-reduced-motion: reduce) {
      .status::after { animation: none; }
    }
  </style>
</head>
<body>
  <main class="bar" role="status" aria-live="polite">
    <span class="status" aria-hidden="true"></span>
    <span class="copy">
      <strong class="title">0i0 正在使用你的电脑</strong>
      <span class="hint" id="hint">正在操作桌面 · 操作完成后自动消失</span>
    </span>
    <span class="shortcut" id="shortcut">Esc 停止</span>
  </main>
  <script>
    // 浮层不挂任何 preload：主进程通过 executeJavaScript 调用
    // window.__0i0OverlaySetState 更新状态，data: 页面拿不到 ipcRenderer。
    let state = { id: "", label: "正在操作桌面", canUseEscape: false }
    const hint = document.getElementById("hint")

    function render(next) {
      state = next || state
      hint.textContent = state.label + " · 操作完成后自动消失"
      document.getElementById("shortcut").style.display =
        state.canUseEscape ? "inline-flex" : "none"
    }

    window.__0i0OverlaySetState = render
    render(state)
  </script>
</body>
</html>`
}

function positionOverlay(window: BrowserWindow): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const { workArea } = display
  window.setPosition(
    Math.round(workArea.x + (workArea.width - overlayWidth) / 2),
    Math.round(workArea.y + 10),
    false,
  )
}

async function ensureOverlay(): Promise<BrowserWindow | null> {
  if (overlay && !overlay.isDestroyed()) return overlay

  const window = new BrowserWindow({
    width: overlayWidth,
    height: overlayHeight,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      // data: 页面不需要任何主进程能力：
      // 不挂 preload（避免把全量 IPC API 暴露给内联 HTML），沙箱开启。
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  })

  overlay = window
  window.setAlwaysOnTop(true, 'screen-saver')
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  window.setContentProtection(true)
  // 居中提示可能覆盖微信搜索框等区域，鼠标事件必须穿透到目标应用。
  window.setIgnoreMouseEvents(true, { forward: true })
  window.on('closed', () => {
    if (overlay === window) overlay = null
    cancelActiveSession()
  })

  try {
    await window.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(overlayHtml())}`)
    positionOverlay(window)
    return window
  } catch {
    if (!window.isDestroyed()) window.destroy()
    if (overlay === window) overlay = null
    return null
  }
}

async function sendState(
  session: ActiveSession,
  canUseEscape: boolean,
): Promise<void> {
  if (!overlay || overlay.isDestroyed()) return
  const payload: OverlayState = {
    id: session.id,
    label: session.label,
    canUseEscape,
  }
  // 浮层没有 preload / IPC，状态直接注入页面里的渲染函数。
  try {
    await overlay.webContents.executeJavaScript(
      `window.__0i0OverlaySetState && window.__0i0OverlaySetState(${JSON.stringify(payload)});`,
      true,
    )
  } catch {
    // 页面尚未就绪或已销毁：浮层只影响提示，忽略即可。
  }
}

/**
 * 开始一次桌面接管并在所有屏幕上置顶显示状态提示。
 * showInactive 只改变层级，不抢走目标软件的键盘焦点。
 */
export async function beginComputerUseSession(
  label: string,
): Promise<ComputerUseSession> {
  clearHideTimer()
  const controller = new AbortController()
  const session: ActiveSession = {
    id: randomUUID(),
    label,
    controller,
    signal: controller.signal,
  }
  activeSession = session

  const canUseEscape = registerEscapeShortcut()
  const window = await ensureOverlay()
  void sendState(session, canUseEscape)
  if (window && activeSession === session) {
    positionOverlay(window)
    window.setAlwaysOnTop(true, 'screen-saver')
    window.showInactive()
  }
  return session
}

/** 执行结束后短暂保留提示，避免连续工具调用之间闪烁。 */
export function finishComputerUseSession(session: ComputerUseSession): void {
  if (activeSession?.id === session.id) activeSession = null
  clearHideTimer()
  hideTimer = setTimeout(hideOverlay, overlayLingerMs)
}

/** 截图时暂时隐藏宿主窗口，避免提示被截进回传给模型的画面。 */
export async function withComputerUseOverlayHidden<T>(
  task: () => Promise<T>,
): Promise<T> {
  const wasVisible = Boolean(overlay && !overlay.isDestroyed() && overlay.isVisible())
  if (wasVisible) overlay?.hide()
  try {
    return await task()
  } finally {
    // 任务期间会话可能已被 Esc 取消（hideOverlay 已执行）。
    // 没有活动会话时不能再把提示重新显示，否则会永久停留在屏幕上。
    if (
      wasVisible
      && activeSession
      && overlay
      && !overlay.isDestroyed()
    ) {
      positionOverlay(overlay)
      overlay.showInactive()
    }
  }
}

app.on('before-quit', () => {
  cancelActiveSession()
  if (overlay && !overlay.isDestroyed()) overlay.destroy()
  overlay = null
})
