import { execFile } from 'node:child_process'
import os from 'node:os'
import { screen } from 'electron'

/**
 * 本机系统信息工具：给「关于我的电脑」这类问题提供真实数据。
 *
 * 全部只读，不访问文件、不执行用户命令；Windows 上用到 PowerShell 的部分
 * 统一强制 UTF-8 输出，避免中文软件名/窗口标题乱码。
 */

function runPowerShell(script: string, timeout = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('该工具目前仅支持 Windows'))
      return
    }
    const command = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n${script}`
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
      {
        timeout,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr ?? '').trim() || error.message
          reject(new Error(detail))
          return
        }
        resolve(String(stdout ?? '').trim())
      },
    )
  })
}

function parseJson<T>(text: string): T | null {
  const value = text.trim()
  if (!value) return null
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

interface WindowsHardwarePayload {
  battery?: {
    percent?: number
    status?: number
  } | null
  disks?: Array<{
    DeviceID?: string
    Size?: number | string
    FreeSpace?: number | string
  }>
}

/** 电池与本地磁盘（Windows） */
async function readWindowsHardware(): Promise<WindowsHardwarePayload> {
  const script = [
    '$battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1',
    '$disks = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | Select-Object DeviceID,Size,FreeSpace',
    '@{',
    '  battery = if ($battery) { @{ percent = $battery.EstimatedChargeRemaining; status = $battery.BatteryStatus } } else { $null }',
    '  disks = @($disks)',
    '} | ConvertTo-Json -Depth 5 -Compress',
  ].join('\n')
  const text = await runPowerShell(script, 8_000)
  return parseJson<WindowsHardwarePayload>(text) ?? {}
}

/**
 * 系统状态：OS、CPU、内存、磁盘、电池、显示器、网络。
 * 不返回任何用户文件内容。
 */
export async function readSystemStatus(): Promise<Record<string, unknown>> {
  const cpus = os.cpus()
  const totalMemory = os.totalmem()
  const freeMemory = os.freemem()
  const primaryDisplayId = screen.getPrimaryDisplay().id

  const displays = screen.getAllDisplays().map((display) => ({
    id: display.id,
    size: `${display.size.width}x${display.size.height}`,
    scaleFactor: display.scaleFactor,
    primary: display.id === primaryDisplayId,
  }))

  const network = Object.entries(os.networkInterfaces()).flatMap(
    ([name, addresses]) =>
      (addresses ?? [])
        .filter((address) => address.family === 'IPv4' && !address.internal)
        .map((address) => ({
          name,
          address: address.address,
          mac: address.mac,
        })),
  )

  let battery: { percent: number; charging: boolean } | null = null
  let disks: Array<{ drive: string; totalBytes: number; freeBytes: number }> = []

  if (process.platform === 'win32') {
    try {
      const hardware = await readWindowsHardware()
      const rawBattery = hardware.battery
      if (rawBattery) {
        const percent = Number(rawBattery.percent)
        battery = {
          percent: Number.isFinite(percent) ? percent : 0,
          // BatteryStatus=2 表示正在充电（Win32_Battery 约定）。
          charging: Number(rawBattery.status) === 2,
        }
      }
      disks = (hardware.disks ?? []).map((disk) => ({
        drive: String(disk.DeviceID ?? ''),
        totalBytes: Number(disk.Size ?? 0),
        freeBytes: Number(disk.FreeSpace ?? 0),
      }))
    } catch {
      // 硬件信息读取失败不影响其余系统信息
    }
  }

  return {
    os: {
      platform: os.platform(),
      release: os.release(),
      version: os.version(),
      arch: os.arch(),
      hostname: os.hostname(),
      user: os.userInfo().username,
    },
    cpu: {
      model: cpus[0]?.model ?? '',
      cores: cpus.length,
      speedMhz: cpus[0]?.speed ?? 0,
      loadAverage: os.loadavg(),
    },
    memory: {
      totalBytes: totalMemory,
      freeBytes: freeMemory,
      usedPercent:
        totalMemory > 0
          ? Math.round(((totalMemory - freeMemory) / totalMemory) * 100)
          : 0,
    },
    uptimeSeconds: os.uptime(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    battery,
    disks,
    displays,
    network,
  }
}

export interface RunningApp {
  processName: string
  title: string
  pid: number
  memoryBytes: number
}

/** 当前有可见窗口的程序（正在使用的应用） */
export async function readRunningApps(): Promise<RunningApp[]> {
  const script = [
    'Get-Process -ErrorAction SilentlyContinue',
    '  | Where-Object { $_.MainWindowTitle }',
    '  | Sort-Object WorkingSet64 -Descending',
    '  | Select-Object -First 40 ProcessName,Id,MainWindowTitle,WorkingSet64',
    '  | ConvertTo-Json -Compress',
  ].join(' ')
  const text = await runPowerShell(script, 10_000)
  const parsed = parseJson<
    | {
        ProcessName?: string
        Id?: number
        MainWindowTitle?: string
        WorkingSet64?: number
      }
    | Array<{
        ProcessName?: string
        Id?: number
        MainWindowTitle?: string
        WorkingSet64?: number
      }>
  >(text)
  if (!parsed) return []
  const list = Array.isArray(parsed) ? parsed : [parsed]
  return list.map((item) => ({
    processName: String(item.ProcessName ?? ''),
    title: String(item.MainWindowTitle ?? ''),
    pid: Number(item.Id ?? 0),
    memoryBytes: Number(item.WorkingSet64 ?? 0),
  }))
}

export interface InstalledApp {
  name: string
  version: string
  publisher: string
  installedAt: string
}

/** 已安装软件（注册表 Uninstall 项），可按关键词过滤 */
export async function readInstalledApps(
  query = '',
  maxResults = 100,
): Promise<InstalledApp[]> {
  // 注意：Windows PowerShell 5.1 不支持行首的管道符，整条管道必须写在同一行。
  const script = [
    "$paths = @('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*');",
    'Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object DisplayName,DisplayVersion,Publisher,InstallDate | Sort-Object DisplayName -Unique | ConvertTo-Json -Compress',
  ].join('\n')
  const text = await runPowerShell(script, 20_000)
  const parsed = parseJson<
    | {
        DisplayName?: string
        DisplayVersion?: string
        Publisher?: string
        InstallDate?: string
      }
    | Array<{
        DisplayName?: string
        DisplayVersion?: string
        Publisher?: string
        InstallDate?: string
      }>
  >(text)
  if (!parsed) return []

  const list = Array.isArray(parsed) ? parsed : [parsed]
  const keyword = query.trim().toLowerCase()
  const limit = Math.min(Math.max(Number(maxResults) || 100, 1), 300)

  return list
    .map((item) => ({
      name: String(item.DisplayName ?? '').trim(),
      version: String(item.DisplayVersion ?? '').trim(),
      publisher: String(item.Publisher ?? '').trim(),
      installedAt: String(item.InstallDate ?? '').trim(),
    }))
    .filter((item) => item.name)
    .filter(
      (item) =>
        !keyword ||
        item.name.toLowerCase().includes(keyword) ||
        item.publisher.toLowerCase().includes(keyword),
    )
    .slice(0, limit)
}
