import { BrowserWindow, screen } from 'electron'

export interface DesktopOverlayStatus {
  app?: string
  title?: string
  text?: string
  paused?: boolean
}

const STATUS_WIDTH = 480
const STATUS_HEIGHT = 76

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
    animation: control-breath 2.8s ease-in-out infinite;
  }
  @keyframes control-breath {
    0%, 100% {
      border-color: rgba(239, 68, 68, 0.62);
      box-shadow: inset 0 0 42px rgba(239, 68, 68, 0.08);
    }
    50% {
      border-color: rgba(239, 68, 68, 1);
      box-shadow: inset 0 0 88px rgba(239, 68, 68, 0.2);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .frame { animation: none; }
  }
  body.paused .frame {
    animation: none;
    border-color: rgba(245, 158, 11, 0.9);
    box-shadow: inset 0 0 70px rgba(245, 158, 11, 0.12);
  }
</style></head>
<body><div class="frame"></div>
<script>
  window.__setPaused = function (paused) { document.body.classList.toggle('paused', !!paused); };
</script></body></html>`

function createOverlayWindow(
  bounds: Electron.Rectangle,
  html: string,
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
    roundedCorners: false,
    thickFrame: false,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.setAlwaysOnTop(true, 'screen-saver')
  window.setIgnoreMouseEvents(true, { forward: true })
  try {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } catch {
    // Windows does not implement this; ignore.
  }

  window.once('ready-to-show', () => {
    if (!window.isDestroyed()) window.showInactive()
  })
  window.webContents.once('did-finish-load', () => {
    if (!window.isDestroyed()) {
      window.setBounds(bounds, false)
      window.showInactive()
    }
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
 * - 不绘制合成鼠标，直接使用系统原生光标
 *
 * 所有窗口都是 click-through，不抢焦点、不挡用户操作。
 */
export class DesktopControlOverlay {
  private statusWindow: BrowserWindow | null = null
  private borderWindows: BrowserWindow[] = []
  private keepVisibleTimer: NodeJS.Timeout | null = null
  private status: DesktopOverlayStatus = {}

  isVisible(): boolean {
    return Boolean(this.statusWindow && !this.statusWindow.isDestroyed())
  }

  show(status: DesktopOverlayStatus = {}): void {
    this.status = { ...status }
    this.ensureWindows()
    this.update(this.status)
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
    this.stopKeepVisible()
    for (const window of [
      this.statusWindow,
      ...this.borderWindows,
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

    this.statusWindow = createOverlayWindow(statusBounds, STATUS_HTML)
    this.syncBorderWindows()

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
    const liveWindows = this.borderWindows.filter(
      (window) => !window.isDestroyed(),
    )
    if (liveWindows.length !== displays.length) {
      for (const window of liveWindows) window.destroy()
      this.borderWindows = displays.map((display) =>
        createOverlayWindow({ ...display.bounds }, BORDER_HTML),
      )
      return
    }

    const orderedWindows = [...liveWindows].sort((left, right) => {
      const a = left.getBounds()
      const b = right.getBounds()
      return a.x - b.x || a.y - b.y
    })
    const orderedDisplays = [...displays].sort(
      (left, right) =>
        left.bounds.x - right.bounds.x ||
        left.bounds.y - right.bounds.y,
    )
    orderedWindows.forEach((window, index) => {
      const bounds = orderedDisplays[index].bounds
      const current = window.getBounds()
      if (
        current.x !== bounds.x ||
        current.y !== bounds.y ||
        current.width !== bounds.width ||
        current.height !== bounds.height
      ) {
        window.setBounds({ ...bounds }, false)
      }
    })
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
    }, 2000)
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

}
