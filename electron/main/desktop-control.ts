import { app, clipboard, desktopCapturer, screen, type Display } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  beginComputerUseSession,
  finishComputerUseSession,
  withComputerUseOverlayHidden,
  type ComputerUseSession,
} from './computer-use-overlay'

/**
 * 桌面控制：截图 / 列窗口 / 激活窗口 / 点击 / 输入 / 按键 / 微信发送。
 *
 * 只有用户批准后才会执行（工具层强制审批），用于操作微信这类 GUI 客户端。
 * 点击坐标默认使用最近一次截图中的像素坐标，内部再换算成 Windows 物理坐标。
 */

interface CaptureMapping {
  width: number
  height: number
  originX: number
  originY: number
  scaleX: number
  scaleY: number
}

interface WechatWindow {
  pid: number
  process: string
  title: string
  hwnd: number
}

interface WindowRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

let lastCapture: CaptureMapping | null = null

async function traceStep(step: string, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    const file = path.join(app.getPath('userData'), 'desktop-control.log')
    const line = JSON.stringify({
      at: new Date().toISOString(),
      step,
      ...detail,
    })
    await fs.appendFile(file, `${line}\n`, 'utf8')
  } catch {
    // 诊断日志失败不能影响桌面操作。
  }
}

class DesktopControlCancelledError extends Error {
  constructor() {
    super('用户已停止电脑操作')
    this.name = 'DesktopControlCancelledError'
  }
}

function ensureNotCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DesktopControlCancelledError()
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  ensureNotCancelled(signal)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DesktopControlCancelledError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function runPowerShell(
  script: string,
  signal?: AbortSignal,
  sta = false,
): Promise<{ ok: boolean; out: string; error?: string; aborted?: boolean }> {
  ensureNotCancelled(signal)
  return new Promise((resolve) => {
    const child = execFile(
      'powershell.exe',
      [
        ...(sta ? ['-Sta'] : []),
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        script,
      ],
      { timeout: 20_000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        signal?.removeEventListener('abort', onAbort)
        if (signal?.aborted) {
          resolve({
            ok: false,
            out: String(stdout ?? ''),
            aborted: true,
            error: '用户已停止电脑操作',
          })
          return
        }
        if (error) {
          resolve({ ok: false, out: String(stdout ?? ''), error: error.message || String(stderr ?? '') })
          return
        }
        resolve({ ok: true, out: String(stdout ?? '') })
      },
    )
    const onAbort = () => child.kill()
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function screenshot(): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  return withComputerUseOverlayHidden(() => captureDisplay(screen.getPrimaryDisplay()))
}

function displayPhysicalBounds(display: Display): {
  x: number
  y: number
  width: number
  height: number
} {
  return {
    x: Math.round(display.bounds.x * display.scaleFactor),
    y: Math.round(display.bounds.y * display.scaleFactor),
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  }
}

function displayForWindowRect(rect: WindowRect): Display {
  const centerX = (rect.left + rect.right) / 2
  const centerY = (rect.top + rect.bottom) / 2
  let best = screen.getPrimaryDisplay()
  let bestDistance = Number.POSITIVE_INFINITY
  for (const display of screen.getAllDisplays()) {
    const bounds = displayPhysicalBounds(display)
    const dx =
      centerX < bounds.x
        ? bounds.x - centerX
        : centerX > bounds.x + bounds.width
          ? centerX - (bounds.x + bounds.width)
          : 0
    const dy =
      centerY < bounds.y
        ? bounds.y - centerY
        : centerY > bounds.y + bounds.height
          ? centerY - (bounds.y + bounds.height)
          : 0
    const distance = dx * dx + dy * dy
    if (distance < bestDistance) {
      bestDistance = distance
      best = display
    }
  }
  return best
}

async function captureDisplay(
  display: Display,
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const physical = displayPhysicalBounds(display)
  const physicalWidth = Math.round(display.size.width * display.scaleFactor)
  const physicalHeight = Math.round(display.size.height * display.scaleFactor)
  // 大屏只回传压缩后的截图给模型；点击前按同一比例还原成物理像素。
  const width = Math.min(1600, physicalWidth)
  const height = Math.round(width * (physicalHeight / physicalWidth))
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width, height },
  })
  const source =
    sources.find((item) => item.display_id === String(display.id)) ?? sources[0]
  if (!source || source.thumbnail.isEmpty()) {
    return { ok: false, error: '无法截取屏幕' }
  }
  // JPEG 压缩：完整 PNG 的 base64 动辄几 MB，回传模型会把请求撑爆。
  const jpeg = source.thumbnail.toJPEG(65)
  const captured = source.thumbnail.getSize()
  lastCapture = {
    width: captured.width,
    height: captured.height,
    originX: physical.x,
    originY: physical.y,
    scaleX: physicalWidth / Math.max(1, captured.width),
    scaleY: physicalHeight / Math.max(1, captured.height),
  }
  return {
    ok: true,
    data: {
      image: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      width: captured.width,
      height: captured.height,
      scaleFactor: display.scaleFactor,
      display: {
        id: display.id,
        x: physical.x,
        y: physical.y,
        width: physical.width,
        height: physical.height,
      },
      coordinateSpace: 'screenshot',
      coordinateNote: '后续 click 的 x/y 使用这张截图的像素坐标',
    },
  }
}

interface BitmapSnapshot {
  width: number
  height: number
  data: Buffer
}

/**
 * 截取微信会话正文区域，用于比较发送前后是否新增了消息气泡。
 * 输入框区域被排除，避免草稿和光标变化造成误判。
 */
async function captureWindowRegion(
  display: Display,
  rect: WindowRect,
  relX: number,
  relY: number,
  relWidth: number,
  relHeight: number,
): Promise<BitmapSnapshot | null> {
  const physical = displayPhysicalBounds(display)
  const width = Math.min(1600, physical.width)
  const height = Math.round(width * (physical.height / physical.width))
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width, height },
  })
  const source =
    sources.find((item) => item.display_id === String(display.id)) ?? sources[0]
  if (!source || source.thumbnail.isEmpty()) return null

  const captured = source.thumbnail.getSize()
  const scaleX = captured.width / Math.max(1, physical.width)
  const scaleY = captured.height / Math.max(1, physical.height)
  const left = Math.max(0, Math.round((rect.left - physical.x) * scaleX))
  const top = Math.max(0, Math.round((rect.top - physical.y) * scaleY))
  const bodyX = left + Math.round(rect.width * relX * scaleX)
  const bodyY = top + Math.round(rect.height * relY * scaleY)
  const bodyWidth = Math.min(
    captured.width - bodyX,
    Math.round(rect.width * relWidth * scaleX),
  )
  const bodyHeight = Math.min(
    captured.height - bodyY,
    Math.round(rect.height * relHeight * scaleY),
  )
  if (bodyWidth <= 0 || bodyHeight <= 0) return null

  const cropped = source.thumbnail.crop({
    x: bodyX,
    y: bodyY,
    width: bodyWidth,
    height: bodyHeight,
  })
  if (cropped.isEmpty()) return null
  const size = cropped.getSize()
  return {
    width: size.width,
    height: size.height,
    data: Buffer.from(cropped.toBitmap()),
  }
}

function captureConversationBody(
  display: Display,
  rect: WindowRect,
): Promise<BitmapSnapshot | null> {
  return captureWindowRegion(display, rect, 0.34, 0.06, 0.62, 0.72)
}

function changedBitmapRatio(before: BitmapSnapshot, after: BitmapSnapshot): number {
  if (before.width !== after.width || before.height !== after.height) return 1
  const pixelCount = Math.min(before.width * before.height, after.width * after.height)
  if (pixelCount <= 0) return 0
  let changed = 0
  // NativeImage.toBitmap() 是 BGRA；忽略 alpha，只比较颜色通道。
  for (let offset = 0; offset + 3 < before.data.length; offset += 4) {
    const diff =
      Math.abs(before.data[offset] - after.data[offset]) +
      Math.abs(before.data[offset + 1] - after.data[offset + 1]) +
      Math.abs(before.data[offset + 2] - after.data[offset + 2])
    if (diff >= 36) changed += 1
  }
  return changed / pixelCount
}

function psEscape(value: string): string {
  return value.replace(/'/g, "''")
}

async function findWechatWindow(
  signal?: AbortSignal,
): Promise<
  { ok: true; window: WechatWindow } | { ok: false; error: string; windows?: unknown[] }
> {
  const result = await runPowerShell(
    "$items = @(Get-Process | Where-Object { $_.MainWindowTitle -ne '' -and $_.ProcessName -match '^(Weixin|WeChat)$' } | " +
      "Select-Object Id,ProcessName,MainWindowTitle,@{Name='Hwnd';Expression={$_.MainWindowHandle.ToInt64()}}); " +
      'ConvertTo-Json -Compress -InputObject $items',
    signal,
  )
  if (!result.ok) return { ok: false, error: result.error || '查找微信窗口失败' }

  try {
    const parsed = result.out.trim() ? JSON.parse(result.out) : []
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    const windows: WechatWindow[] = rows
      .map((row: Record<string, unknown>) => ({
        pid: Number(row.Id ?? 0),
        process: String(row.ProcessName ?? ''),
        title: String(row.MainWindowTitle ?? ''),
        hwnd: Number(row.Hwnd ?? 0),
      }))
      .filter((row: WechatWindow) => row.pid > 0 && row.hwnd > 0)
    if (windows.length === 0) {
      return { ok: false, error: '没有找到已登录且显示主窗口的微信' }
    }
    if (windows.length > 1) {
      return {
        ok: false,
        error: '检测到多个微信主窗口，请只保留一个已登录的微信窗口后重试',
        windows,
      }
    }
    return { ok: true, window: windows[0] }
  } catch {
    return { ok: false, error: '解析微信窗口信息失败' }
  }
}

async function activateWindowByPid(pid: number, signal?: AbortSignal): Promise<boolean> {
  const result = await runPowerShell(
    "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopFocusNative{[DllImport(\"user32.dll\")]public static extern bool ShowWindow(IntPtr hWnd,int cmd);[DllImport(\"user32.dll\")]public static extern bool SetForegroundWindow(IntPtr hWnd);[DllImport(\"user32.dll\")]public static extern bool BringWindowToTop(IntPtr hWnd);[DllImport(\"user32.dll\")]public static extern bool SetWindowPos(IntPtr hWnd,IntPtr after,int x,int y,int w,int h,uint flags);[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);}';" +
      `$p=Get-Process -Id ${Math.trunc(pid)} -ErrorAction Stop; $h=$p.MainWindowHandle;` +
      // Windows 会阻止后台进程直接抢占前台；短暂模拟 Alt 可解除前台锁。
      '[void][DesktopFocusNative]::ShowWindow($h,9);' +
      '[DesktopFocusNative]::keybd_event(0x12,0,0,[UIntPtr]::Zero);' +
      '[DesktopFocusNative]::keybd_event(0x12,0,2,[UIntPtr]::Zero);' +
      '[void][DesktopFocusNative]::BringWindowToTop($h);' +
      '[void][DesktopFocusNative]::SetWindowPos($h,[IntPtr]::Zero,0,0,0,0,0x0003);' +
      '[void][DesktopFocusNative]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300;' +
      '([DesktopFocusNative]::GetForegroundWindow() -eq $h)',
    signal,
  )
  return result.ok && /true/i.test(result.out)
}

async function getWindowRect(pid: number, signal?: AbortSignal): Promise<WindowRect | null> {
  const result = await runPowerShell(
    "Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class WindowRectNative{[StructLayout(LayoutKind.Sequential)]public struct RECT{public int Left;public int Top;public int Right;public int Bottom;}[DllImport(\"user32.dll\")]public static extern bool GetWindowRect(IntPtr hWnd,out RECT rect);}';" +
      `$p=Get-Process -Id ${Math.trunc(pid)} -ErrorAction Stop;` +
      '$r=New-Object WindowRectNative+RECT;' +
      'if (-not [WindowRectNative]::GetWindowRect($p.MainWindowHandle,[ref]$r)) { exit 2 };' +
      '@{left=$r.Left;top=$r.Top;right=$r.Right;bottom=$r.Bottom}|ConvertTo-Json -Compress',
    signal,
  )
  if (!result.ok) return null
  try {
    const row = JSON.parse(result.out) as Record<string, unknown>
    const left = Number(row.left)
    const top = Number(row.top)
    const right = Number(row.right)
    const bottom = Number(row.bottom)
    if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) {
      return null
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top }
  } catch {
    return null
  }
}

/** 强制把窗口带到前台：绕过 Windows 的前台锁定。$target 需先指向目标进程。 */
function focusWindowScript(targetExpression: string): string {
  return (
    `Add-Type -TypeDefinition @'\n` +
    `using System;\nusing System.Runtime.InteropServices;\n` +
    `public class CuForceFocus {\n` +
    `  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);\n` +
    `  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);\n` +
    `  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);\n` +
    `  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);\n` +
    `  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();\n` +
    `  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);\n` +
    `  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();\n` +
    `  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool c);\n` +
    `  [DllImport("user32.dll")] public static extern IntPtr SetFocus(IntPtr h);\n` +
    `}\n'@\n` +
    `${targetExpression}\n` +
    `if (-not $target) { exit 2 }\n` +
    `$h = $target.MainWindowHandle\n` +
    `[CuForceFocus]::ShowWindow($h, 9) | Out-Null\n` +
    `[CuForceFocus]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null\n` +
    `[CuForceFocus]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null\n` +
    `$fg = [CuForceFocus]::GetForegroundWindow()\n` +
    `$fgPid = 0\n` +
    `$fgThread = [CuForceFocus]::GetWindowThreadProcessId($fg, [ref]$fgPid)\n` +
    `$cur = [CuForceFocus]::GetCurrentThreadId()\n` +
    `[CuForceFocus]::AttachThreadInput($cur, $fgThread, $true) | Out-Null\n` +
    `[CuForceFocus]::SetForegroundWindow($h) | Out-Null\n` +
    `[CuForceFocus]::BringWindowToTop($h) | Out-Null\n` +
    `[CuForceFocus]::SetFocus($h) | Out-Null\n` +
    `[CuForceFocus]::AttachThreadInput($cur, $fgThread, $false) | Out-Null\n` +
    `$target.Id`
  )
}

async function clickPhysical(
  x: number,
  y: number,
  button = 'left',
  signal?: AbortSignal,
): Promise<boolean> {
  const down = button === 'right' ? '0x0008' : button === 'middle' ? '0x0020' : '0x0002'
  const up = button === 'right' ? '0x0010' : button === 'middle' ? '0x0040' : '0x0004'
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopClickNative{[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,int e);}';` +
      `[DesktopClickNative]::SetCursorPos(${Math.round(x)},${Math.round(y)}); Start-Sleep -Milliseconds 100;` +
      `[DesktopClickNative]::mouse_event(${down},0,0,0,0); [DesktopClickNative]::mouse_event(${up},0,0,0,0);`,
    signal,
  )
  return result.ok
}

async function scrollDownPhysical(
  x: number,
  y: number,
  notches = 6,
  signal?: AbortSignal,
): Promise<boolean> {
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopWheelNative{[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,int e);}';` +
      `[DesktopWheelNative]::SetCursorPos(${Math.round(x)},${Math.round(y)}); Start-Sleep -Milliseconds 100;` +
      Array.from({ length: Math.max(1, notches) })
        .map(() => '[DesktopWheelNative]::mouse_event(0x0800,0,0,-120,0); Start-Sleep -Milliseconds 80;')
        .join(''),
    signal,
  )
  return result.ok
}

async function scrollPhysical(
  x: number,
  y: number,
  delta: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const notches = Math.max(1, Math.min(30, Math.abs(Math.round(delta))))
  // Windows 滚轮正 delta 向上；工具约定正数向下滚动。
  const wheelDelta = delta > 0 ? -120 : 120
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopWheelNative2{[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,int e);}';` +
      `[DesktopWheelNative2]::SetCursorPos(${Math.round(x)},${Math.round(y)}); Start-Sleep -Milliseconds 80;` +
      Array.from({ length: notches })
        .map(() => `[DesktopWheelNative2]::mouse_event(0x0800,0,0,${wheelDelta},0); Start-Sleep -Milliseconds 60;`)
        .join(''),
    signal,
  )
  return result.ok
}

async function movePhysical(
  x: number,
  y: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopMoveNative{[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);}';` +
      `[DesktopMoveNative]::SetCursorPos(${Math.round(x)},${Math.round(y)});`,
    signal,
  )
  return result.ok
}

async function dragPhysical(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  signal?: AbortSignal,
): Promise<boolean> {
  const steps = 18
  const moveScript = Array.from({ length: steps }, (_, index) => {
    const t = (index + 1) / steps
    const x = Math.round(fromX + (toX - fromX) * t)
    const y = Math.round(fromY + (toY - fromY) * t)
    return `[DesktopDragNative]::SetCursorPos(${x},${y}); Start-Sleep -Milliseconds 30;`
  }).join('')
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopDragNative{[DllImport("user32.dll")]public static extern bool SetCursorPos(int X,int Y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,int e);}';` +
      `[DesktopDragNative]::SetCursorPos(${Math.round(fromX)},${Math.round(fromY)}); Start-Sleep -Milliseconds 120;` +
      `[DesktopDragNative]::mouse_event(0x0002,0,0,0,0); Start-Sleep -Milliseconds 80;` +
      moveScript +
      `Start-Sleep -Milliseconds 120; [DesktopDragNative]::mouse_event(0x0004,0,0,0,0);`,
    signal,
  )
  return result.ok
}

async function windowControl(
  pid: number,
  operation: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const showCommand =
    operation === 'minimize'
      ? 6
      : operation === 'maximize'
        ? 3
        : operation === 'restore'
          ? 9
          : operation === 'close'
            ? 0
            : -1
  if (showCommand < 0) return { ok: false, error: `不支持的窗口操作：${operation}` }
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopWindowNative{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr hWnd,int nCmdShow);}';` +
      `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if (-not $p -or $p.MainWindowHandle -eq 0) { exit 2 };` +
      `[DesktopWindowNative]::ShowWindow($p.MainWindowHandle, ${showCommand})`,
    signal,
  )
  return result.ok
    ? { ok: true, data: { pid, operation } }
    : { ok: false, error: '窗口操作失败' }
}

async function uiTree(
  pid: number,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  if (pid <= 0) return { ok: false, error: '需要 pid' }
  const script = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, ${pid})
$window = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $condition)
if (-not $window) { exit 2 }
$all = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$items = @()
foreach ($el in $all) {
  $name = $el.Current.Name
  if (-not $name) { continue }
  $rect = $el.Current.BoundingRectangle
  $items += [pscustomobject]@{
    name = $name
    type = $el.Current.ControlType.ProgrammaticName
    x = [int]$rect.X
    y = [int]$rect.Y
    width = [int]$rect.Width
    height = [int]$rect.Height
  }
  if ($items.Count -ge 200) { break }
}
$items | ConvertTo-Json -Compress
`
  const result = await runPowerShell(script, signal)
  if (!result.ok) return { ok: false, error: '读取控件树失败' }
  try {
    const parsed = result.out.trim() ? JSON.parse(result.out) : []
    const nodes = Array.isArray(parsed) ? parsed : [parsed]
    return { ok: true, data: { pid, nodes } }
  } catch {
    return { ok: false, error: '解析控件树失败' }
  }
}

async function launchApp(
  appPath: string,
  args: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const pathValue = appPath.trim()
  if (!pathValue) return { ok: false, error: '需要 app_path' }
  const processName = path
    .basename(pathValue)
    .replace(/\.exe$/i, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
  const start = await runPowerShell(
    `$proc = Start-Process -FilePath '${psEscape(pathValue)}'` +
      (args.trim() ? ` -ArgumentList '${psEscape(args)}'` : '') +
      ' -PassThru; $proc.Id',
    signal,
  )
  if (!start.ok) return { ok: false, error: start.error || '启动程序失败' }
  const pid = Number(start.out.trim()) || 0

  await sleep(1200, signal)
  const targetExpression = processName
    ? `$target = Get-Process -Name '${psEscape(processName)}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`
    : `$target = Get-Process -Id ${pid} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`
  const focus = await runPowerShell(focusWindowScript(targetExpression), signal)
  return {
    ok: true,
    data: {
      launched: true,
      pid,
      focused: focus.ok,
    },
  }
}


async function pressKeys(keys: string, signal?: AbortSignal): Promise<boolean> {
  const keyMap: Record<string, number> = {
    '{ENTER}': 0x0d,
    '^a': 0x41,
    '^{ENTER}': 0x0d,
  }
  const vk = keyMap[keys]
  if (vk == null) {
    // 保持对模型自定义 SendKeys 参数的兼容；微信主流程不再使用这条分支。
    const result = await runPowerShell(
      `$ws = New-Object -ComObject WScript.Shell; $ws.SendKeys('${psEscape(keys)}')`,
      signal,
    )
    return result.ok
  }
  const withControl = keys === '^a' || keys === '^{ENTER}'
  const result = await runPowerShell(
    `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class DesktopKeyNative{[DllImport("user32.dll")]public static extern void keybd_event(byte bVk,byte bScan,uint dwFlags,UIntPtr dwExtraInfo);}';` +
      (withControl
        ? '[DesktopKeyNative]::keybd_event(0x11,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 30;'
        : '') +
      `[DesktopKeyNative]::keybd_event(${vk},0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 30;` +
      `[DesktopKeyNative]::keybd_event(${vk},0,2,[UIntPtr]::Zero);` +
      (withControl
        ? ' Start-Sleep -Milliseconds 30; [DesktopKeyNative]::keybd_event(0x11,0,2,[UIntPtr]::Zero);'
        : ''),
    signal,
  )
  return result.ok
}

async function typeText(text: string, signal?: AbortSignal): Promise<boolean> {
  const encoded = Buffer.from(text, 'utf8').toString('base64')
  // SendKeys 对中文和表情不稳定；SendInput 的 Unicode 模式不占用用户的剪贴板。
  const result = await runPowerShell(
    `$source = @'
using System;
using System.Runtime.InteropServices;

public class DesktopKeyboardNative {
  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public INPUTUNION u;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION {
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [DllImport("user32.dll", SetLastError = true)]
  private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  public static void Type(string text) {
    const uint INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_UNICODE = 4;
    const uint KEYEVENTF_KEYUP = 2;
    foreach (char ch in text) {
      INPUT down = new INPUT();
      down.type = INPUT_KEYBOARD;
      down.u.ki.wScan = ch;
      down.u.ki.dwFlags = KEYEVENTF_UNICODE;

      INPUT up = new INPUT();
      up.type = INPUT_KEYBOARD;
      up.u.ki.wScan = ch;
      up.u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;

      SendInput(2, new INPUT[] { down, up }, Marshal.SizeOf(typeof(INPUT)));
      System.Threading.Thread.Sleep(2);
    }
  }
}
'@
Add-Type -TypeDefinition $source
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))
[DesktopKeyboardNative]::Type($text)`,
    signal,
  )
  return result.ok
}

/**
 * 在微信输入框内选择并复制当前草稿，用来判断消息是否已经提交。
 * 原剪贴板会尽量按完整格式备份并恢复，聊天内容不会写入日志。
 */
async function readFocusedSelection(signal?: AbortSignal): Promise<string | null> {
  const result = await runPowerShell(
    `Add-Type -AssemblyName System.Windows.Forms
$original = [Windows.Forms.Clipboard]::GetDataObject()
$backup = @{}
if ($original) {
  foreach ($format in $original.GetFormats()) {
    try {
      $value = $original.GetData($format)
      if ($null -ne $value) { $backup[$format] = $value }
    } catch {}
  }
}
[Windows.Forms.Clipboard]::Clear()
$ws = New-Object -ComObject WScript.Shell
$ws.SendKeys('^a')
Start-Sleep -Milliseconds 80
$ws.SendKeys('^c')
Start-Sleep -Milliseconds 220
$text = [Windows.Forms.Clipboard]::GetText()
try {
  $replacement = New-Object Windows.Forms.DataObject
  foreach ($key in $backup.Keys) {
    try { $replacement.SetData($key, $backup[$key]) } catch {}
  }
  if ($replacement.GetFormats().Count -gt 0) {
    [Windows.Forms.Clipboard]::SetDataObject($replacement, $true)
  } else {
    [Windows.Forms.Clipboard]::Clear()
  }
} catch {}
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$text))`,
    signal,
    true,
  )
  if (!result.ok) return null
  try {
    return Buffer.from(result.out.trim(), 'base64').toString('utf8')
  } catch {
    return null
  }
}

async function sendWechatByUi(
  chat: string,
  text: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  if (process.platform !== 'win32') {
    return { ok: false, error: '微信桌面控制在当前系统上不可用' }
  }
  if (!text.trim()) return { ok: false, error: '消息内容不能为空' }
  if (text.length > 4000) return { ok: false, error: '单条微信消息不能超过 4000 个字符' }

  ensureNotCancelled(signal)
  await traceStep('wechat_send.start')
  const found = await findWechatWindow(signal)
  if (!found.ok) return found
  await traceStep('wechat_send.window_found', { pid: found.window.pid })
  if (!(await activateWindowByPid(found.window.pid, signal))) {
    return { ok: false, error: '无法激活微信窗口，请先将微信恢复到桌面后重试' }
  }
  await traceStep('wechat_send.activated')
  await sleep(250, signal)

  const rect = await getWindowRect(found.window.pid, signal)
  if (!rect) return { ok: false, error: '无法读取微信窗口位置' }
  await traceStep('wechat_send.rect', {
    width: rect.width,
    height: rect.height,
  })
  const conversationDisplay = displayForWindowRect(rect)

  if (chat) {
    const searchBefore = await withComputerUseOverlayHidden(() =>
      captureWindowRegion(conversationDisplay, rect, 0, 0.04, 0.43, 0.42),
    )
    // 微信 4 的 Ctrl+F 会打开“搜一搜”，不是联系人搜索。
    // 左侧顶部搜索框是联系人搜索入口，必须直接点击。
    const searchX = rect.left + Math.max(135, Math.round(rect.width * 0.18))
    const searchY = rect.top + Math.min(60, Math.max(48, Math.round(rect.height * 0.08)))
    if (!(await clickPhysical(searchX, searchY, 'left', signal))) {
      return { ok: false, error: '无法聚焦微信搜索框' }
    }
    await traceStep('wechat_send.search_clicked')
    await sleep(250, signal)
    await pressKeys('^a', signal)
    await sleep(80, signal)
    if (!(await typeText(chat, signal))) return { ok: false, error: '无法输入微信群/联系人名称' }
    await traceStep('wechat_send.search_typed', { chars: chat.length })
    await sleep(1200, signal)
    const searchAfter = await withComputerUseOverlayHidden(() =>
      captureWindowRegion(conversationDisplay, rect, 0, 0.04, 0.43, 0.42),
    )
    const searchChangedRatio =
      searchBefore && searchAfter
        ? changedBitmapRatio(searchBefore, searchAfter)
        : 0
    await traceStep('wechat_send.search_results_diff', {
      captured: Boolean(searchAfter),
      changedRatio: Number(searchChangedRatio.toFixed(6)),
    })
    if (!searchBefore || !searchAfter || searchChangedRatio < 0.0015) {
      return {
        ok: false,
        error: '微信联系人搜索结果没有出现，已停止，避免误发到当前会话',
      }
    }
    // 搜索框回车只会收起结果，不会打开联系人；必须点击结果面板第一项。
    const resultX = rect.left + Math.round(rect.width * 0.18)
    const resultY = rect.top + Math.round(rect.height * 0.19)
    if (!(await clickPhysical(resultX, resultY, 'left', signal))) {
      return { ok: false, error: '无法点击微信联系人搜索结果' }
    }
    await traceStep('wechat_send.result_clicked')
    await sleep(900, signal)
  }

  await scrollDownPhysical(
    rect.left + Math.round(rect.width * 0.65),
    rect.top + Math.round(rect.height * 0.45),
    6,
    signal,
  )
  await sleep(300, signal)
  const beforeConversation = await withComputerUseOverlayHidden(() =>
    captureConversationBody(conversationDisplay, rect),
  )
  await traceStep('wechat_send.before_snapshot', {
    captured: Boolean(beforeConversation),
  })

  // 微信主窗口底部是消息输入区，右侧是发送按钮。按窗口尺寸计算，
  // 避免固定全屏坐标在窗口移动、缩放后失效。
  const inputX = rect.left + Math.round(rect.width * 0.55)
  const inputY = rect.bottom - Math.min(125, Math.round(rect.height * 0.19))
  if (!(await clickPhysical(inputX, inputY, 'left', signal))) {
    return { ok: false, error: '无法聚焦微信消息输入框' }
  }
  await traceStep('wechat_send.input_clicked')
  await sleep(220, signal)
  await pressKeys('^a', signal)
  await sleep(80, signal)
  if (!(await typeText(text, signal))) return { ok: false, error: '无法输入微信消息' }
  await traceStep('wechat_send.text_typed', { chars: text.length })
  await sleep(250, signal)

  // 回车发送比按窗口比例猜“发送”按钮坐标可靠；输入框保持焦点时直接提交。
  if (!(await pressKeys('{ENTER}', signal))) {
    return { ok: false, error: '消息已输入，但发送按键执行失败' }
  }
  await traceStep('wechat_send.enter_sent')
  await sleep(450, signal)

  // 回到输入框读取当前草稿：发送成功后输入框应为空。
  // 如果草稿仍在，说明该微信版本使用 Ctrl+Enter 发送，再补一次按键。
  if (!(await clickPhysical(inputX, inputY, 'left', signal))) {
    return {
      ok: false,
      error: '消息已输入，但无法确认是否发送成功',
      data: { sent: false, needsVisualVerification: true },
    }
  }
  await sleep(100, signal)
  await traceStep('wechat_send.verification_start')
  let draft = await readFocusedSelection(signal)
  await traceStep('wechat_send.verification_read', {
    draftLength: draft?.length ?? null,
  })
  let sentVia = 'enter'
  if (draft === null) {
    return {
      ok: false,
      error: '消息已输入，但无法读取微信输入框状态，不能确认发送成功',
      data: { sent: false, needsVisualVerification: true },
    }
  }
  if (draft.trim() !== '') {
    await pressKeys('^{ENTER}', signal)
    await traceStep('wechat_send.ctrl_enter_sent')
    await sleep(500, signal)
    await clickPhysical(inputX, inputY, 'left', signal)
    await sleep(100, signal)
    draft = await readFocusedSelection(signal)
    await traceStep('wechat_send.verification_read_after_ctrl_enter', {
      draftLength: draft?.length ?? null,
    })
    sentVia = 'ctrl+enter'
  }
  if (draft === null || draft.trim() !== '') {
    return {
      ok: false,
      error: '微信输入框仍有未发送内容，消息没有确认发送成功',
      data: {
        sent: false,
        verified: false,
        chat: chat || '当前会话',
        text,
        needsVisualVerification: true,
      },
    }
  }

  await sleep(650, signal)
  await scrollDownPhysical(
    rect.left + Math.round(rect.width * 0.65),
    rect.top + Math.round(rect.height * 0.45),
    6,
    signal,
  )
  await sleep(250, signal)
  const afterConversation = await withComputerUseOverlayHidden(() =>
    captureConversationBody(conversationDisplay, rect),
  )
  const conversationChangedRatio =
    beforeConversation && afterConversation
      ? changedBitmapRatio(beforeConversation, afterConversation)
      : 0
  await traceStep('wechat_send.conversation_diff', {
    captured: Boolean(afterConversation),
    changedRatio: Number(conversationChangedRatio.toFixed(6)),
  })
  if (!beforeConversation || !afterConversation || conversationChangedRatio < 0.0015) {
    return {
      ok: false,
      error: '微信输入框已清空，但没有检测到会话区域新增消息，不能确认发送成功',
      data: {
        sent: false,
        verified: false,
        chat: chat || '当前会话',
        text,
        verification: 'conversation-body-unchanged',
        needsVisualVerification: true,
      },
    }
  }

  await traceStep('wechat_send.capture_start')

  const captured = await withComputerUseOverlayHidden(() =>
    captureDisplay(conversationDisplay),
  )
  await traceStep('wechat_send.capture_done', { ok: captured.ok })
  return {
    ok: captured.ok,
    ...(captured.ok ? {} : { error: captured.error }),
    data: {
      sent: true,
      verified: true,
      verification: 'message-input-cleared-and-conversation-changed',
      sentVia,
      chat: chat || '当前会话',
      text,
      needsVisualVerification: false,
      message: '已确认微信输入框清空且会话区域出现新内容，消息成功提交；回传截图可用于核对联系人和气泡内容。',
      ...(captured.data && typeof captured.data === 'object' ? captured.data : {}),
    },
  }
}

function runPowerShellFile(
  filePath: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean; out: string; error?: string; aborted?: boolean }> {
  ensureNotCancelled(signal)
  return new Promise((resolve) => {
    const child = execFile(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', filePath],
      { timeout: 40_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        signal?.removeEventListener('abort', onAbort)
        if (signal?.aborted) {
          resolve({ ok: false, out: String(stdout ?? ''), aborted: true, error: '用户已停止电脑操作' })
          return
        }
        if (error) {
          resolve({ ok: false, out: String(stdout ?? ''), error: error.message || String(stderr ?? '') })
          return
        }
        resolve({ ok: true, out: String(stdout ?? '') })
      },
    )
    const onAbort = () => child.kill()
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function ocrScreenshot(
  imageDataUrl: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const base64 = String(imageDataUrl).split(',')[1] ?? ''
  if (!base64) return { ok: false, error: '截图数据为空' }
  const dir = app.getPath('temp')
  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  const imagePath = path.join(dir, `0i0-ocr-${stamp}.jpg`)
  const jsonPath = path.join(dir, `0i0-ocr-${stamp}.json`)
  const scriptPath = path.join(dir, `0i0-ocr-${stamp}.ps1`)
  await fs.writeFile(imagePath, Buffer.from(base64, 'base64'))

  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
$asyncTypeName = 'IAsyncOperation' + [char]96 + '1'
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq $asyncTypeName
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('${psEscape(imagePath)}')) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$language = New-Object Windows.Globalization.Language('zh-Hans-CN')
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$lines = @()
foreach ($line in $result.Lines) {
  $words = @()
  foreach ($word in $line.Words) {
    $r = $word.BoundingRect
    $words += [pscustomobject]@{ text = $word.Text; x = [int]$r.X; y = [int]$r.Y; width = [int]$r.Width; height = [int]$r.Height }
  }
  $lines += [pscustomobject]@{ text = $line.Text; words = $words }
}
$payload = [pscustomobject]@{ text = $result.Text; lines = $lines }
[System.IO.File]::WriteAllText('${psEscape(jsonPath)}', ($payload | ConvertTo-Json -Depth 6 -Compress), [System.Text.Encoding]::UTF8)
`
  await fs.writeFile(scriptPath, script, 'utf8')
  const result = await runPowerShellFile(scriptPath, signal)
  try {
    const raw = (await fs.readFile(jsonPath, 'utf8')).replace(/^\uFEFF/, '')
    return { ok: true, data: JSON.parse(raw) }
  } catch {
    return { ok: false, error: result.error || 'OCR 识别失败' }
  } finally {
    await fs.rm(imagePath, { force: true }).catch(() => undefined)
    await fs.rm(jsonPath, { force: true }).catch(() => undefined)
    await fs.rm(scriptPath, { force: true }).catch(() => undefined)
  }
}

async function executeDesktopAction(
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const action = String(args.action ?? '').trim()
  ensureNotCancelled(signal)

  if (action === 'screenshot') {
    const pid = Number(args.pid ?? 0)
    if (Number.isFinite(pid) && pid > 0) {
      const rect = await getWindowRect(pid, signal)
      if (!rect) return { ok: false, error: '无法读取目标窗口位置' }
      return withComputerUseOverlayHidden(() =>
        captureDisplay(displayForWindowRect(rect)),
      )
    }
    return screenshot()
  }

  if (action === 'ocr') {
    const shot = await withComputerUseOverlayHidden(() => screenshot())
    const image = (shot.data as { image?: string } | undefined)?.image
    if (!shot.ok || !image) return { ok: false, error: '截图失败，无法 OCR' }
    return ocrScreenshot(image, signal)
  }

  if (action === 'find_window') {
    const title = String(args.title ?? '').trim()
    const process = String(args.process ?? '').trim()
    if (!title && !process) return { ok: false, error: '需要 title 或 process' }
    const lines: string[] = []
    if (title) lines.push(`$_.MainWindowTitle -like '*${psEscape(title)}*'`)
    if (process) lines.push(`$_.ProcessName -like '*${psEscape(process)}*'`)
    const result = await runPowerShell(
      `$items = @(Get-Process | Where-Object { ($_.MainWindowTitle -ne '') -and (${lines.join(' -or ')}) } | ` +
        'Select-Object Id,ProcessName,MainWindowTitle); ' +
        'ConvertTo-Json -Compress -InputObject $items',
      signal,
    )
    if (!result.ok) return { ok: false, error: result.error }
    try {
      const parsed = result.out.trim() ? JSON.parse(result.out) : []
      const windows = Array.isArray(parsed) ? parsed : [parsed]
      return { ok: true, data: { windows, unique: windows.length === 1 } }
    } catch {
      return { ok: false, error: '读取窗口失败' }
    }
  }

  if (action === 'list_windows') {
    const result = await runPowerShell(
      "Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | " +
        'Select-Object Id,ProcessName,MainWindowTitle | ConvertTo-Json -Compress',
      signal,
    )
    if (!result.ok) return { ok: false, error: result.error }
    try {
      const windows = result.out.trim() ? JSON.parse(result.out) : []
      return { ok: true, data: { windows: Array.isArray(windows) ? windows : [windows] } }
    } catch {
      return { ok: false, error: '读取窗口列表失败' }
    }
  }

  if (action === 'focus_window') {
    const title = String(args.title ?? '').trim()
    const pid = Number(args.pid ?? 0)
    if (!title && !pid) return { ok: false, error: '需要 title 或 pid' }
    const target = pid > 0
      ? `$target = Get-Process -Id ${pid} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1`
      : `$target = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like '*${psEscape(title)}*' } | Select-Object -First 1`
    const result = await runPowerShell(focusWindowScript(target), signal)
    return result.ok
      ? { ok: true, data: { activated: true, pid: Number(result.out.trim()) || pid || undefined } }
      : { ok: false, error: '找不到或无法激活窗口' }
  }

  if (action === 'wechat_send') {
    return sendWechatByUi(
      String(args.chat ?? '').trim(),
      String(args.text ?? ''),
      signal,
    )
  }

  if (action === 'click') {
    const x = Number(args.x ?? -1)
    const y = Number(args.y ?? -1)
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
      return { ok: false, error: '需要 x/y 坐标' }
    }
    const physicalX = lastCapture
      ? lastCapture.originX + x * lastCapture.scaleX
      : x
    const physicalY = lastCapture
      ? lastCapture.originY + y * lastCapture.scaleY
      : y
    const button = String(args.button ?? 'left')
    const double = Boolean(args.double)
    if (!(await clickPhysical(physicalX, physicalY, button, signal))) {
      return { ok: false, error: '点击屏幕失败' }
    }
    if (double) {
      await sleep(120, signal)
      if (!(await clickPhysical(physicalX, physicalY, button, signal))) {
        return { ok: false, error: '双击屏幕失败' }
      }
    }
    return {
      ok: true,
      data: {
        clicked: true,
        x,
        y,
        physicalX: Math.round(physicalX),
        physicalY: Math.round(physicalY),
        coordinateSpace: lastCapture ? 'screenshot' : 'screen',
      },
    }
  }

  if (action === 'move') {
    const x = Number(args.x ?? -1)
    const y = Number(args.y ?? -1)
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
      return { ok: false, error: '需要 x/y 坐标' }
    }
    const physicalX = lastCapture ? lastCapture.originX + x * lastCapture.scaleX : x
    const physicalY = lastCapture ? lastCapture.originY + y * lastCapture.scaleY : y
    return (await movePhysical(physicalX, physicalY, signal))
      ? { ok: true, data: { moved: true, x, y } }
      : { ok: false, error: '移动鼠标失败' }
  }

  if (action === 'scroll') {
    const x = Number(args.x ?? -1)
    const y = Number(args.y ?? -1)
    const delta = Number(args.delta ?? args.scroll ?? 3)
    if (!Number.isFinite(delta) || delta === 0) {
      return { ok: false, error: '需要非 0 的 delta' }
    }
    const hasPoint = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0
    const physicalX = hasPoint
      ? lastCapture
        ? lastCapture.originX + x * lastCapture.scaleX
        : x
      : 0
    const physicalY = hasPoint
      ? lastCapture
        ? lastCapture.originY + y * lastCapture.scaleY
        : y
      : 0
    const ok = await scrollPhysical(physicalX, physicalY, delta, signal)
    return ok
      ? { ok: true, data: { scrolled: true, delta, notches: Math.abs(Math.round(delta)) } }
      : { ok: false, error: '滚动失败' }
  }

  if (action === 'drag') {
    const fromX = Number(args.from_x ?? args.x ?? -1)
    const fromY = Number(args.from_y ?? args.y ?? -1)
    const toX = Number(args.to_x ?? args.toX ?? -1)
    const toY = Number(args.to_y ?? args.toY ?? -1)
    if ([fromX, fromY, toX, toY].some((value) => !Number.isFinite(value) || value < 0)) {
      return { ok: false, error: '需要 from_x/from_y/to_x/to_y' }
    }
    const convert = (x: number, y: number) => ({
      x: lastCapture ? lastCapture.originX + x * lastCapture.scaleX : x,
      y: lastCapture ? lastCapture.originY + y * lastCapture.scaleY : y,
    })
    const from = convert(fromX, fromY)
    const to = convert(toX, toY)
    const ok = await dragPhysical(from.x, from.y, to.x, to.y, signal)
    return ok
      ? { ok: true, data: { dragged: true, from: [fromX, fromY], to: [toX, toY] } }
      : { ok: false, error: '拖拽失败' }
  }

  if (action === 'window_bounds') {
    const pid = Number(args.pid ?? 0)
    if (!Number.isFinite(pid) || pid <= 0) return { ok: false, error: '需要 pid' }
    const rect = await getWindowRect(pid, signal)
    return rect ? { ok: true, data: { pid, rect } } : { ok: false, error: '读取窗口位置失败' }
  }

  if (action === 'window_action') {
    const pid = Number(args.pid ?? 0)
    const operation = String(args.operation ?? '').trim()
    if (!Number.isFinite(pid) || pid <= 0) return { ok: false, error: '需要 pid' }
    return windowControl(pid, operation, signal)
  }

  if (action === 'ui_tree') {
    return uiTree(Number(args.pid ?? 0), signal)
  }

  if (action === 'clipboard_read') {
    return { ok: true, data: { text: clipboard.readText() } }
  }

  if (action === 'clipboard_write') {
    const text = String(args.text ?? '')
    clipboard.writeText(text)
    return { ok: true, data: { written: text.length } }
  }

  if (action === 'launch_app') {
    return launchApp(
      String(args.app_path ?? args.path ?? ''),
      String(args.args ?? ''),
      signal,
    )
  }

  if (action === 'type') {
    const text = String(args.text ?? '')
    if (!text) return { ok: false, error: '输入内容不能为空' }
    return (await typeText(text, signal))
      ? { ok: true, data: { typed: text.length } }
      : { ok: false, error: '输入文字失败' }
  }

  if (action === 'key') {
    const keys = String(args.keys ?? '').trim()
    if (!keys) return { ok: false, error: '按键不能为空' }
    return (await pressKeys(keys, signal))
      ? { ok: true, data: { pressed: keys } }
      : { ok: false, error: '按键失败' }
  }

  return { ok: false, error: `不支持的桌面控制动作：${action}` }
}

function computerUseLabel(action: string): string {
  if (action === 'wechat_send') return '正在操作微信'
  if (action === 'screenshot') return '正在查看屏幕'
  if (action === 'ocr') return '正在识别屏幕文字'
  if (action === 'list_windows' || action === 'find_window') return '正在读取桌面窗口'
  if (action === 'focus_window') return '正在切换窗口'
  if (action === 'window_action' || action === 'window_bounds') return '正在调整窗口'
  if (action === 'ui_tree') return '正在读取界面控件'
  if (action === 'scroll') return '正在滚动页面'
  if (action === 'drag') return '正在拖拽'
  if (action === 'move' || action === 'click') return '正在操作鼠标'
  if (action === 'clipboard_read' || action === 'clipboard_write') return '正在读写剪贴板'
  if (action === 'launch_app') return '正在启动程序'
  return '正在操作桌面'
}

export async function controlDesktop(
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const action = String(args.action ?? '').trim()
  const session: ComputerUseSession = await beginComputerUseSession(
    computerUseLabel(action),
  )
  try {
    return await executeDesktopAction(args, session.signal)
  } catch (error) {
    if (error instanceof DesktopControlCancelledError || session.signal.aborted) {
      return {
        ok: false,
        cancelled: true,
        error: '用户已停止电脑操作',
      }
    }
    throw error
  } finally {
    finishComputerUseSession(session)
  }
}
