import { BrowserWindow, screen } from 'electron'

export interface DesktopOverlayStatus {
  app?: string
  title?: string
  text?: string
  paused?: boolean
}

const STATUS_WIDTH = 480
const STATUS_HEIGHT = 76
const CURSOR_SIZE = 64
const CURSOR_CENTER = 22

function dataUrl(html: string): string {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}

const STATUS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  body { font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif; color: #fff; }
  .pill {
    display: flex; align-items: center; gap: 12px; height: 56px; margin: 10px 12px;
    padding: 0 16px; border-radius: 16px; box-sizing: border-box;
    background: rgba(15, 17, 23, 0.94);
    border: 1px solid rgba(239, 68, 68, 0.55);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  }
  .dot {
    width: 10px; height: 10px; border-radius: 50%; background: #ef4444;
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.65); animation: pulse 1.5s infinite;
    flex: 0 0 auto;
  }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }
    70% { box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
    100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }
  .text { min-width: 0; flex: 1 1 auto; }
  .title { font-size: 13px; font-weight: 600; letter-spacing: 0.2px; }
  .sub {
    margin-top: 2px; font-size: 11px; color: #9ca3af;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 290px;
  }
  .hint { flex: 0 0 auto; font-size: 10px; color: #6b7280; white-space: nowrap; }
  body.paused .pill { border-color: rgba(245, 158, 11, 0.6); }
  body.paused .dot { background: #f59e0b; animation: none; }
</style></head>
<body>
  <div class="pill">
    <span class="dot"></span>
    <div class="text">
      <div class="title">0i0 正在操作电脑</div>
      <div class="sub" id="sub">正在观察屏幕…</div>
    </div>
    <div class="hint">Ctrl+Alt+Shift+Esc 停止</div>
  </div>
  <script>
    window.__setStatus = function (status) {
      var sub = document.getElementById('sub');
      var label = status.text || status.title || status.app || '正在操作…';
      if (status.app && status.text) label = status.app + ' · ' + status.text;
      sub.textContent = label;
      document.body.classList.toggle('paused', !!status.paused);
    };
  </script>
</body></html>`

const BORDER_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  .frame {
    position: fixed; inset: 0; box-sizing: border-box;
    border: 2px solid rgba(239, 68, 68, 0.9);
    box-shadow: inset 0 0 70px rgba(239, 68, 68, 0.14);
  }
  body.paused .frame { border-color: rgba(245, 158, 11, 0.9); box-shadow: inset 0 0 70px rgba(245, 158, 11, 0.12); }
</style></head>
<body><div class="frame"></div>
<script>
  window.__setPaused = function (paused) { document.body.classList.toggle('paused', !!paused); };
</script></body></html>`

const CURSOR_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  .ring {
    position: absolute; left: 8px; top: 8px; width: 28px; height: 28px;
    border: 2px solid rgba(239, 68, 68, 0.95); border-radius: 50%;
    box-shadow: 0 0 14px rgba(239, 68, 68, 0.65), inset 0 0 8px rgba(239, 68, 68, 0.25);
  }
  .dot {
    position: absolute; left: 20px; top: 20px; width: 4px; height: 4px;
    border-radius: 50%; background: #ef4444;
  }
  .label {
    position: absolute; left: 36px; top: 34px; font-size: 9px; font-weight: 700;
    color: #ef4444; text-shadow: 0 1px 2px #000; font-family: "Segoe UI", system-ui, sans-serif;
  }
</style></head>
<body><div class="ring"></div><div class="dot"></div><div class="label">0i0</div></body></html>`

function createOverlayWindow(
  bounds: Electron.Rectangle,
  html: string,
  protectFromCapture: boolean,
): BrowserWindow {
  const window = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.setAlwaysOnTop(true, 'screen-saver')
  window.setIgnoreMouseEvents(true, { forward: true })
  if (protectFromCapture) {
    try {
      // Keep only the synthetic cursor out of model screenshots. The status
      // strip and red frame must remain visible to screen sharing tools so
      // users can always tell when desktop control is active.
      window.setContentProtection(true)
    } catch {
      // Older Windows builds do not support display affinity.
    }
  }
  try {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } catch {
    // Windows does not implement this; ignore.
  }

  window.once('ready-to-show', () => {
    if (!window.isDestroyed()) window.showInactive()
  })
  window.webContents.once('did-finish-load', () => {
    if (!window.isDestroyed()) window.showInactive()
  })
  setTimeout(() => {
    if (!window.isDestroyed() && !window.isVisible()) {
      window.showInactive()
    }
  }, 200)
  void window.loadURL(dataUrl(html))
  return window
}

/**
 * 可见的桌面控制层：
 * - 顶部状态条「0i0 正在操作电脑」
 * - 全屏红色边框
 * - 跟随真实鼠标的 0i0 光标环
 *
 * 所有窗口都是 click-through，不抢焦点、不挡用户操作。
 */
export class DesktopControlOverlay {
  private statusWindow: BrowserWindow | null = null
  private borderWindows: BrowserWindow[] = []
  private cursorWindow: BrowserWindow | null = null
  private cursorTimer: NodeJS.Timeout | null = null
  private keepVisibleTimer: NodeJS.Timeout | null = null
  private status: DesktopOverlayStatus = {}

  isVisible(): boolean {
    return Boolean(this.statusWindow && !this.statusWindow.isDestroyed())
  }

  show(status: DesktopOverlayStatus = {}): void {
    this.status = { ...status }
    this.ensureWindows()
    this.update(this.status)
    this.startCursorTracking()
    this.startKeepVisible()
  }

  update(status: DesktopOverlayStatus): void {
    this.status = { ...this.status, ...status }
    const payload = JSON.stringify(this.status)
    if (this.statusWindow && !this.statusWindow.isDestroyed()) {
      void this.statusWindow.webContents
        .executeJavaScript(`window.__setStatus(${payload})`)
        .catch(() => {})
    }
    this.setPaused(this.status.paused === true)
  }

  setPaused(paused: boolean): void {
    this.status.paused = paused
    const payload = paused ? 'true' : 'false'
    if (this.statusWindow && !this.statusWindow.isDestroyed()) {
      void this.statusWindow.webContents
        .executeJavaScript(
          `window.__setStatus(${JSON.stringify(this.status)})`,
        )
        .catch(() => {})
    }
    for (const window of this.borderWindows) {
      if (!window.isDestroyed()) {
        void window.webContents
          .executeJavaScript(`window.__setPaused(${payload})`)
          .catch(() => {})
      }
    }
  }

  hide(): void {
    this.stopCursorTracking()
    this.stopKeepVisible()
    for (const window of [
      this.statusWindow,
      ...this.borderWindows,
      this.cursorWindow,
    ]) {
      if (window && !window.isDestroyed()) {
        try {
          window.destroy()
        } catch {
          // Already destroyed.
        }
      }
    }
    this.statusWindow = null
    this.borderWindows = []
    this.cursorWindow = null
    this.status = {}
  }

  private ensureWindows(): void {
    if (this.statusWindow && !this.statusWindow.isDestroyed()) return

    const cursorPoint = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursorPoint)
    const workArea = display.workArea
    const statusBounds: Electron.Rectangle = {
      x: Math.round(workArea.x + (workArea.width - STATUS_WIDTH) / 2),
      y: workArea.y + 16,
      width: STATUS_WIDTH,
      height: STATUS_HEIGHT,
    }

    this.statusWindow = createOverlayWindow(statusBounds, STATUS_HTML, false)
    this.syncBorderWindows()
    this.cursorWindow = createOverlayWindow(
      {
        x: cursorPoint.x - CURSOR_CENTER,
        y: cursorPoint.y - CURSOR_CENTER,
        width: CURSOR_SIZE,
        height: CURSOR_SIZE,
      },
      CURSOR_HTML,
      true,
    )

    this.statusWindow.webContents.once('did-finish-load', () => {
      if (this.statusWindow && !this.statusWindow.isDestroyed()) {
        this.update(this.status)
      }
    })
    for (const window of this.borderWindows) {
      window.webContents.once('did-finish-load', () => {
        this.setPaused(this.status.paused === true)
      })
    }
  }

  private syncBorderWindows(): void {
    const displays = screen.getAllDisplays()
    const existingBounds = this.borderWindows
      .filter((window) => !window.isDestroyed())
      .map((window) => window.getBounds())
      .sort((left, right) => left.x - right.x || left.y - right.y)
    const displayBounds = displays
      .map((display) => display.bounds)
      .sort((left, right) => left.x - right.x || left.y - right.y)
    const matches =
      existingBounds.length === displayBounds.length &&
      displayBounds.every((bounds, index) => {
        const existing = existingBounds[index]
        return (
          existing.x === bounds.x &&
          existing.y === bounds.y &&
          existing.width === bounds.width &&
          existing.height === bounds.height
        )
      })

    if (matches) return

    for (const window of this.borderWindows) {
      if (!window.isDestroyed()) window.destroy()
    }
    this.borderWindows = displays.map((display) =>
      createOverlayWindow(display.bounds, BORDER_HTML, false),
    )
  }

  private startCursorTracking(): void {
    if (this.cursorTimer) return
    this.cursorTimer = setInterval(() => {
      if (!this.cursorWindow || this.cursorWindow.isDestroyed()) return
      const point = screen.getCursorScreenPoint()
      try {
        // setPosition is cheaper than setBounds and reduces the flicker of a
        // moving transparent window.
        this.cursorWindow.setPosition(
          point.x - CURSOR_CENTER,
          point.y - CURSOR_CENTER,
          false,
        )
      } catch {
        // A display change can momentarily invalidate the position.
      }
    }, 16)
  }

  private startKeepVisible(): void {
    if (this.keepVisibleTimer) return
    this.keepVisibleTimer = setInterval(() => {
      if (!this.statusWindow || this.statusWindow.isDestroyed()) {
        this.ensureWindows()
        return
      }

      this.positionStatusWindow()
      this.syncBorderWindows()
      for (const window of [
        this.statusWindow,
        ...this.borderWindows,
        this.cursorWindow,
      ]) {
        if (!window || window.isDestroyed()) continue
        try {
          window.setAlwaysOnTop(true, 'screen-saver')
          window.showInactive()
          window.moveTop()
        } catch {
          // Window may be closing.
        }
      }
    }, 1000)
  }

  private stopKeepVisible(): void {
    if (this.keepVisibleTimer) {
      clearInterval(this.keepVisibleTimer)
      this.keepVisibleTimer = null
    }
  }

  private positionStatusWindow(): void {
    if (!this.statusWindow || this.statusWindow.isDestroyed()) return
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const workArea = display.workArea
    const bounds: Electron.Rectangle = {
      x: Math.round(workArea.x + (workArea.width - STATUS_WIDTH) / 2),
      y: workArea.y + 16,
      width: STATUS_WIDTH,
      height: STATUS_HEIGHT,
    }
    const current = this.statusWindow.getBounds()
    if (current.x !== bounds.x || current.y !== bounds.y) {
      this.statusWindow.setBounds(bounds, false)
    }
  }

  private stopCursorTracking(): void {
    if (this.cursorTimer) {
      clearInterval(this.cursorTimer)
      this.cursorTimer = null
    }
  }
}
