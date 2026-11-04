import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export type DesktopPathOptions = {
  allowedCDriveRoots?: string[]
  defaultRoot?: string
}

/**
 * C 盘仍然排除的系统目录。
 *
 * 产品策略是「除系统文件外整台电脑都可操作」，所以不再用六个用户文件夹
 * 做白名单；改为黑名单：只要不落在 Windows / Program Files / ProgramData /
 * 系统还原 / 用户配置缓存 / 凭据目录，就可以读写。
 */
const BLOCKED_C_ROOTS = [
  'C:\\Windows',
  'C:\\Windows.old',
  'C:\\Program Files',
  'C:\\Program Files (x86)',
  'C:\\ProgramData',
  'C:\\$Recycle.Bin',
  'C:\\$WinREAgent',
  'C:\\System Volume Information',
  'C:\\Recovery',
  'C:\\Boot',
  'C:\\EFI',
  'C:\\PerfLogs',
  'C:\\Config.Msi',
  'C:\\Documents and Settings',
  'C:\\Users\\All Users',
  'C:\\Users\\Default',
]

const BLOCKED_C_FILES = [
  'C:\\pagefile.sys',
  'C:\\hiberfil.sys',
  'C:\\swapfile.sys',
  'C:\\DumpStack.log.tmp',
]

/** 用户目录下属于系统缓存/凭据的内容，不做普通文件读写。 */
const SENSITIVE_PROFILE_DIRS = [
  'appdata',
  '.ssh',
  '.aws',
  '.gnupg',
  '.kube',
  '.docker',
  '.azure',
]

export function defaultAllowedCDriveRoots(): string[] {
  // 保留给「工作区/搜索起点」使用：这是用户常用的内容目录，不是访问白名单。
  const home = os.homedir()
  return ['Desktop', 'Pictures', 'Documents', 'Downloads', 'Videos', 'Music']
    .map((name) => path.join(home, name))
    .filter(Boolean)
}

export function desktopDriveLetter(target: string): string {
  const normalized = target.replaceAll('/', '\\')
  const driveMatch =
    normalized.match(/^([a-zA-Z]):\\/) ??
    normalized.match(/^\\\\[?.]\\([a-zA-Z]):\\/)
  return driveMatch?.[1]?.toUpperCase() ?? ''
}

function isPathInside(target: string, root: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  )
}

function isBlockedWindowsPath(target: string): boolean {
  const resolved = path.resolve(target)
  const normalized = resolved.toLowerCase()

  if (BLOCKED_C_FILES.map((item) => item.toLowerCase()).includes(normalized)) {
    return true
  }
  if (BLOCKED_C_ROOTS.some((root) => isPathInside(resolved, root))) {
    return true
  }

  // C:\Users\<用户名>\AppData、.ssh、.aws… 属于系统缓存或凭据，不开放。
  const relative = path.relative('C:\\', resolved)
  const parts = relative.split(path.sep).filter(Boolean)
  if (parts[0]?.toLowerCase() !== 'users' || parts.length < 3) {
    return false
  }
  const profileEntry = parts[2].toLowerCase()
  if (SENSITIVE_PROFILE_DIRS.includes(profileEntry)) {
    return true
  }
  return parts.length === 3 && profileEntry.startsWith('ntuser')
}

export function assertDesktopPathAllowed(
  target: string,
  // 保留参数以兼容现有调用；当前策略是黑名单，不再按白名单限制 C 盘。
  _allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): void {
  if (target.startsWith('\\\\')) {
    throw new Error('桌面工具仅允许访问本机路径，不能访问网络或设备路径。')
  }

  const resolved = path.resolve(target)
  const drive = desktopDriveLetter(resolved)
  if (!drive) {
    throw new Error('请使用本地绝对路径，例如 D:\\项目\\文件.txt。')
  }
  if (drive === 'C' && isBlockedWindowsPath(resolved)) {
    throw new Error(
      'C 盘的系统目录、用户配置缓存和凭据目录不可访问；'
        + '桌面、文档、项目目录以及其他本地磁盘都可以操作。',
    )
  }
}

export async function assertResolvedDesktopPathAllowed(
  target: string,
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): Promise<void> {
  assertDesktopPathAllowed(target, allowedCDriveRoots)

  let probe = path.resolve(target)
  while (true) {
    try {
      const realPath = await fs.realpath(probe)
      assertDesktopPathAllowed(realPath, allowedCDriveRoots)
      return
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error
      const parent = path.dirname(probe)
      if (parent === probe) break
      probe = parent
    }
  }
}

export async function availableDesktopDrives(
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): Promise<
  Array<{
    drive: string
    path: string
    restricted: boolean
    allowedPaths?: string[]
    blockedPaths?: string[]
  }>
> {
  const drives: Array<{
    drive: string
    path: string
    restricted: boolean
    allowedPaths?: string[]
    blockedPaths?: string[]
  }> = []
  const cDriveRoots = allowedCDriveRoots
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`
    try {
      await fs.access(root)
      drives.push({
        drive: `${letter}:`,
        path: root,
        restricted: letter === 'C',
        ...(letter === 'C'
          ? {
              allowedPaths: cDriveRoots,
              blockedPaths: BLOCKED_C_ROOTS,
            }
          : {}),
      })
    } catch {
      // Missing drives are simply omitted.
    }
  }
  return drives
}

export async function desktopWorkspaceRoot(
  environment: NodeJS.ProcessEnv = process.env,
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): Promise<string> {
  const configured = String(environment.DESKTOP_TOOLS_WORKSPACE ?? '').trim()
  if (configured) {
    await assertResolvedDesktopPathAllowed(configured, allowedCDriveRoots)
    return path.resolve(configured)
  }

  const currentDrive = desktopDriveLetter(process.cwd())
  const candidates = [
    currentDrive && currentDrive !== 'C' ? `${currentDrive}:\\` : '',
    'H:\\',
    'G:\\',
    'F:\\',
    'E:\\',
    'D:\\',
  ].filter(Boolean)

  for (const root of candidates) {
    try {
      await fs.access(root)
      return path.join(root, '0i0-workspace')
    } catch {
      // Try the next non-system drive.
    }
  }

  throw new Error('没有可用的非 C 盘工作目录，请连接或启用其他本地磁盘。')
}

export async function resolveDesktopPath(
  input: unknown,
  environment: NodeJS.ProcessEnv = process.env,
  options: DesktopPathOptions = {},
): Promise<string> {
  const value = String(input ?? '').trim()
  const fallbackRoot =
    options.defaultRoot?.trim() ||
    (await desktopWorkspaceRoot(environment, options.allowedCDriveRoots))
  const target = path.isAbsolute(value)
    ? path.resolve(value)
    : path.resolve(fallbackRoot, value)
  await assertResolvedDesktopPathAllowed(
    target,
    options.allowedCDriveRoots,
  )
  return target
}
