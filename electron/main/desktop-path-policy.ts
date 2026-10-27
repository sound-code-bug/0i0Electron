import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export type DesktopPathOptions = {
  allowedCDriveRoots?: string[]
  defaultRoot?: string
}

export function defaultAllowedCDriveRoots(): string[] {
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

export function assertDesktopPathAllowed(
  target: string,
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): void {
  const inputDrive = desktopDriveLetter(target)
  if (target.startsWith('\\\\')) {
    throw new Error('桌面工具仅允许访问本机允许目录，不能访问网络或设备路径。')
  }

  const resolved = path.resolve(target)
  const drive = desktopDriveLetter(resolved)
  if (drive === 'C') {
    const allowed = allowedCDriveRoots.some((root) =>
      isPathInside(resolved, root),
    )
    if (!allowed) {
      throw new Error(
        'C 盘仅允许访问当前用户的桌面、图片、文档、下载、视频和音乐目录；Windows、Program Files、AppData、ProgramData 等系统目录永久禁止。',
      )
    }
  }
  if (!drive) {
    throw new Error('请使用非 C 盘的绝对路径，例如 D:\\项目\\文件.txt。')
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
  }>
> {
  const drives: Array<{
    drive: string
    path: string
    restricted: boolean
    allowedPaths?: string[]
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
        ...(letter === 'C' ? { allowedPaths: cDriveRoots } : {}),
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
