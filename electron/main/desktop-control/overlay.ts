import { BrowserWindow, screen } from 'electron'

export interface DesktopOverlayStatus {
  app?: string
  title?: string
  text?: string
  /** 这一步要做什么（自然语言），显示在状态条主文案位置。 */
  step?: string
  /** 步骤序号徽标，例如「第 3 步」。 */
  stepNo?: string
  /** 本次操作的总目标，作为副文案常驻。 */
  goal?: string
  paused?: boolean
}

const STATUS_WIDTH = 560
const STATUS_HEIGHT = 104

function dataUrl(html: string): string {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}

/**
 * 物理像素 → DIP。
 *
 * helper 回报的落点是物理像素，Electron 的窗口 bounds 是 DIP；Windows 在
 * 125%/150% 缩放下两者差得很远，直接用会让光环落到窗口外（点了像没反应）。
 */
function toDipPoint(x: number, y: number): { x: number; y: number } {
  const api = screen as unknown as {
    screenToDipPoint?: (point: {
      x: number
      y: number
    }) => { x: number; y: number }
  }
  if (typeof api.screenToDipPoint === 'function') {
    try {
      const dip = api.screenToDipPoint({ x, y })
      if (dip && Number.isFinite(dip.x) && Number.isFinite(dip.y)) {
        return { x: dip.x, y: dip.y }
      }
    } catch {
      // 非 Windows 平台没有这个 API，退回按缩放比折算。
    }
  }
  const scale = screen.getPrimaryDisplay().scaleFactor || 1
  return { x: x / scale, y: y / scale }
}

const STATUS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }
  body { font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif; color: #fff; }
  .pill {
    display: flex; align-items: center; gap: 12px; min-height: 80px; margin: 8px 12px;
    padding: 10px 16px; border-radius: 16px; box-sizing: border-box;
    background: rgba(15, 17, 23, 0.94);
    border: 1px solid rgba(239, 68, 68, 0.55);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  }
  .dot {
    width: 10px; height: 10px; border-radius: 50%; background: #ef4444;
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.65); animation: pulse 1.5s infinite;
    flex: 0 0 auto; align-self: flex-start; margin-top: 6px;
  }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }
    70% { box-shadow: 0 0 0 10px rgba(239, 68, 68, 0); }
    100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
  }
  .text { min-width: 0; flex: 1 1 auto; }
  .head { display: flex; align-items: center; gap: 8px; }
  .title { font-size: 12px; font-weight: 600; color: #fca5a5; letter-spacing: 0.2px; }
  .step-no {
    display: none; flex: 0 0 auto; font-size: 10px; line-height: 15px;
    padding: 0 7px; border-radius: 999px; color: #fecaca;
    border: 1px solid rgba(239, 68, 68, 0.45); background: rgba(239, 68, 68, 0.1);
  }
  .step {
    margin-top: 5px; font-size: 14px; font-weight: 600; line-height: 19px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    animation: step-in 220ms ease-out;
  }
  @keyframes step-in {
    from { opacity: 0.25; transform: translateY(2px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .detail {
    margin-top: 3px; font-size: 11px; line-height: 15px; color: #9ca3af;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .hint { flex: 0 0 auto; font-size: 10px; color: #6b7280; white-space: nowrap; }
  body.paused .pill { border-color: rgba(245, 158, 11, 0.6); }
  body.paused .dot { background: #f59e0b; animation: none; }
  body.paused .title { color: #fbbf24; }
  body.paused .step-no { color: #fde68a; border-color: rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.1); }
  @media (prefers-reduced-motion: reduce) {
    .dot { animation: none; }
    .step { animation: none; }
  }
</style></head>
<body>
  <div class="pill">
    <span class="dot"></span>
    <div class="text">
      <div class="head">
        <span class="title">0i0 正在操作电脑</span>
        <span class="step-no" id="stepNo"></span>
      </div>
      <div class="step" id="stepText">正在观察屏幕…</div>
      <div class="detail" id="detail"></div>
    </div>
    <div class="hint">Ctrl+Alt+Shift+Esc 停止</div>
  </div>
  <script>
    var lastStep = '';
    window.__setStatus = function (status) {
      var stepNode = document.getElementById('stepText');
      var detailNode = document.getElementById('detail');
      var noNode = document.getElementById('stepNo');
      var step = status.step || status.text || status.title || status.app || '正在操作…';
      // 文案没变就不重放动画，避免观察刷新时主文案反复闪。
      if (step !== lastStep) {
        stepNode.textContent = step;
        stepNode.style.animation = 'none';
        void stepNode.offsetWidth;
        stepNode.style.animation = '';
        lastStep = step;
      }
      var parts = [];
      if (status.goal) parts.push('目标：' + status.goal);
      if (status.app) parts.push(status.app);
      if (status.title && status.title !== status.app) parts.push(status.title);
      if (status.text && status.text !== step) parts.push(status.text);
      detailNode.textContent = parts.join(' · ');
      if (status.stepNo) {
        noNode.textContent = status.stepNo;
        noNode.style.display = 'inline-block';
      } else {
        noNode.textContent = '';
        noNode.style.display = 'none';
      }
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

  /* 合成光标：图标跟随系统指针并盖住原生箭头；只绘制，不拦截鼠标。 */
  .agent-cursor {
    position: fixed; left: 0; top: 0;
    width: 44px; height: 44px; margin: -8px 0 0 -8px;
    display: none; pointer-events: none; z-index: 5;
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))
            drop-shadow(0 0 6px rgba(31, 72, 209, 0.55));
  }
  .agent-cursor svg {
    display: block; width: 100%; height: 100%;
    transform: scaleX(-1);
  }
  body.paused .agent-cursor {
    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))
            drop-shadow(0 0 6px rgba(245, 158, 11, 0.6));
  }

  /* 点击反馈：烟花绽放。 */
  .fireworks { position: fixed; inset: 0; overflow: hidden; pointer-events: none; }
  .burst-flash {
    position: absolute; width: 76px; height: 76px; margin: -38px 0 0 -38px;
    border-radius: 999px;
    background: radial-gradient(
      circle,
      rgba(255, 255, 255, 1) 0%,
      rgba(255, 224, 140, 0.9) 30%,
      rgba(255, 138, 76, 0.45) 52%,
      rgba(239, 68, 68, 0) 74%
    );
    animation: burst-flash 460ms ease-out forwards;
  }
  .spark {
    position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px;
    border-radius: 999px; background: var(--spark-color);
    box-shadow: 0 0 10px var(--spark-color), 0 0 24px var(--spark-color),
                0 0 40px var(--spark-color);
    animation: spark-fly 820ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  .spark::after {
    content: ''; position: absolute; inset: 2px; border-radius: 999px;
    background: #fff; opacity: 0.95;
  }
  @keyframes burst-flash {
    0% { transform: scale(0.35); opacity: 1; }
    100% { transform: scale(2); opacity: 0; }
  }
  @keyframes spark-fly {
    0% { transform: translate(0, 0) scale(1.4); opacity: 1; }
    70% { opacity: 1; }
    100% { transform: translate(var(--dx), var(--dy)) scale(0.1); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .burst-flash, .spark { animation-duration: 260ms; }
  }
</style></head>
<body>
  <div class="frame"></div>
  <div class="agent-cursor" id="agentCursor">
    <svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
      <path d="M659.044 818.258l170.272-510.792-510.802 170.26 228.98 111.562 111.55 228.97z" fill="#DFEAFF"></path>
      <path d="M602.114 851.79a29.994 29.994 0 0 1-26.96-16.86l-126.48-259.602-259.604-126.48a30 30 0 0 1 3.654-55.43L792.592 193.46a30 30 0 0 1 37.948 37.948l-199.956 599.87a30.008 30.008 0 0 1-28.47 20.512zM281.418 427.098l202.834 98.824a29.994 29.994 0 0 1 13.83 13.828l98.82 202.832 157.742-473.226-473.226 157.742z" fill="#1F48D1"></path>
      <path d="M469.738 584.264a29.9 29.9 0 0 1-21.212-8.788c-11.716-11.714-11.716-30.71 0-42.426l77.224-77.224c11.714-11.716 30.71-11.716 42.426 0 11.716 11.716 11.716 30.71 0 42.426l-77.224 77.224a29.908 29.908 0 0 1-21.214 8.788z" fill="#1F48D1"></path>
    </svg>
  </div>
  <div class="fireworks" id="fireworks"></div>
<script>
  window.__setPaused = function (paused) { document.body.classList.toggle('paused', !!paused); };
  window.__setCursor = function (payload) {
    var node = document.getElementById('agentCursor');
    if (!node || !payload) return;
    node.style.display = payload.visible ? 'block' : 'none';
    if (payload.visible) {
      node.style.left = Math.round(payload.x) + 'px';
      node.style.top = Math.round(payload.y) + 'px';
    }
  };
  window.__burst = function (payload) {
    var layer = document.getElementById('fireworks');
    if (!layer || !payload) return;
    var x = Math.round(payload.x);
    var y = Math.round(payload.y);
    var kind = payload.kind === 'right' || payload.kind === 'double'
      ? payload.kind
      : 'left';
    var repeat = kind === 'double' ? 2 : 1;
    for (var index = 0; index < repeat; index += 1) {
      (function (delay) {
        window.setTimeout(function () {
          var flash = document.createElement('span');
          flash.className = 'burst-flash';
          flash.style.left = x + 'px';
          flash.style.top = y + 'px';
          layer.appendChild(flash);
          window.setTimeout(function () { flash.remove(); }, 460);

          var palette = kind === 'right'
            ? ['#FFB060', '#FFD166', '#FFFFFF', '#FB923C']
            : ['#FFD166', '#FF6B6B', '#4CC9F0', '#FFFFFF', '#F72585', '#EF4444'];
          var count = kind === 'double' ? 12 : 20;
          for (var i = 0; i < count; i += 1) {
            var spark = document.createElement('span');
            spark.className = 'spark';
            var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
            var distance = 58 + Math.random() * 58;
            spark.style.left = x + 'px';
            spark.style.top = y + 'px';
            spark.style.setProperty('--dx', (Math.cos(angle) * distance).toFixed(1) + 'px');
            spark.style.setProperty('--dy', (Math.sin(angle) * distance).toFixed(1) + 'px');
            spark.style.setProperty('--spark-color', palette[i % palette.length]);
            layer.appendChild(spark);
            window.setTimeout(function (node) {
              return function () { node.remove(); };
            }(spark), 900);
          }
        }, delay);
      })(index * 120);
    }
  };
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
 * - 顶部状态条「0i0 正在操作电脑」，显示总目标、第 N 步、这一步要做什么
 * - 全屏红色边框
 * - 合成光标跟随系统指针（原色镜像图标盖住原生箭头）
 * - 每次点击在落点绽放烟花（仅粒子 + 中心闪光），让用户看清点在哪里
 *
 * 所有窗口都是 click-through，不抢焦点、不挡用户操作。
 */
export class DesktopControlOverlay {
  private statusWindow: BrowserWindow | null = null
  private borderWindows: BrowserWindow[] = []
  private keepVisibleTimer: NodeJS.Timeout | null = null
  private cursorTimer: NodeJS.Timeout | null = null
  private status: DesktopOverlayStatus = {}

  isVisible(): boolean {
    return Boolean(this.statusWindow && !this.statusWindow.isDestroyed())
  }

  show(status: DesktopOverlayStatus = {}): void {
    this.status = { ...status }
    this.ensureWindows()
    this.update(this.status)
    this.startKeepVisible()
    // 不再绘制合成猫爪光标：用户要求用系统原生光标，猫爪始终隐藏。
    // 烟花反馈保留，照常由 pulseClick 绘制。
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
    this.stopCursorTracking()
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

  /**
   * 在屏幕坐标画一次点击反馈。
   *
   * 每个显示器一个透明覆盖窗，这里按各窗口自己的 bounds 换算成窗口内坐标；
   * 落点不在该窗口范围就直接跳过，所以多屏也不会画错地方。
   *
   * fromPhysical=true 表示传入的是 helper 回报的物理像素（Windows 缩放时
   * 与 DIP 有 1.25/1.5 倍差），先换算再定位。
   */
  pulseClick(
    x: number,
    y: number,
    kind: 'left' | 'right' | 'double' = 'left',
    fromPhysical = false,
  ): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (!this.statusWindow || this.statusWindow.isDestroyed()) {
      // 会话已结束或覆盖层被关闭，没有可画的宿主窗口。
      return
    }
    const dip = fromPhysical ? toDipPoint(x, y) : { x, y }
    for (const window of this.borderWindows) {
      if (!window || window.isDestroyed()) continue
      const bounds = window.getBounds()
      const localX = Math.round(dip.x - bounds.x)
      const localY = Math.round(dip.y - bounds.y)
      if (
        localX < 0 ||
        localY < 0 ||
        localX > bounds.width ||
        localY > bounds.height
      ) {
        continue
      }
      void window.webContents
        .executeJavaScript(
          `window.__burst && window.__burst(${JSON.stringify({
            x: localX,
            y: localY,
            kind,
          })})`,
        )
        .catch(() => {})
      // 落点只属于一个显示器，画完即止。
      return
    }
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

  /**
   * 合成光标跟随系统指针。
   *
   * helper 用 SendInput 移动的是真实系统光标，原生箭头会露在自定义图标
   * 底下。这里每 40ms 读一次指针位置，把镜像后的原色图标画在同一处并
   * 略微放大，盖住原生箭头，让「看到的图标」和「实际点击位置」一致。
   * screen API 返回 DIP，与覆盖窗 bounds 是同一坐标系。
   */
  private startCursorTracking(): void {
    if (this.cursorTimer) return
    const tick = () => {
      const point = screen.getCursorScreenPoint()
      const display = screen.getDisplayNearestPoint(point)
      for (const window of this.borderWindows) {
        if (!window || window.isDestroyed()) continue
        const bounds = window.getBounds()
        const localX = Math.round(point.x - bounds.x)
        const localY = Math.round(point.y - bounds.y)
        const visible =
          Math.abs(bounds.x - display.bounds.x) < 2 &&
          Math.abs(bounds.y - display.bounds.y) < 2
        void window.webContents
          .executeJavaScript(
            `window.__setCursor && window.__setCursor(${JSON.stringify({
              x: localX,
              y: localY,
              visible,
            })})`,
          )
          .catch(() => {})
      }
    }
    tick()
    this.cursorTimer = setInterval(tick, 40)
  }

  private stopCursorTracking(): void {
    if (this.cursorTimer) {
      clearInterval(this.cursorTimer)
      this.cursorTimer = null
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
