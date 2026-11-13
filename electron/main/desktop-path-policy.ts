import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export type DesktopPathOptions = {
  allowedCDriveRoots?: string[]
  defaultRoot?: string
}

/**
 * 路径策略：除 Windows 自身 ACL 之外不再做产品级拦截。
 *
 * 产品定位是「把当前 Windows 用户能操作的权限全部交给 0i0」：
 * - 本地磁盘、映射盘、UNC 网络路径都允许；
 * - 读写是否成功由 Windows 用户权限、文件锁和 ACL 决定，
 *   需要管理员的动作（Program Files、System32、HKLM 等）走 run_as_admin 提权；
 * - 这里只负责把相对路径解析成绝对路径。
 */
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

export function assertDesktopPathAllowed(
  target: string,
  // 保留参数以兼容现有调用；当前不再按目录做白名单/黑名单。
  _allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): void {
  if (!String(target ?? '').trim()) {
    throw new Error('路径不能为空')
  }
}

export async function assertResolvedDesktopPathAllowed(
  target: string,
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): Promise<void> {
  assertDesktopPathAllowed(target, allowedCDriveRoots)

  // 解析符号链接/目录联接，最终是否可读写仍交给系统权限判断。
  let probe = path.resolve(target)
  while (true) {
    try {
      await fs.realpath(probe)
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
  _allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
): Promise<
  Array<{
    drive: string
    path: string
    restricted: boolean
  }>
> {
  const drives: Array<{
    drive: string
    path: string
    restricted: boolean
  }> = []
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`
    try {
      await fs.access(root)
      drives.push({
        drive: `${letter}:`,
        path: root,
        restricted: false,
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
    currentDrive ? `${currentDrive}:\\` : '',
    'H:\\',
    'G:\\',
    'F:\\',
    'E:\\',
    'D:\\',
    'C:\\',
  ].filter(Boolean)

  for (const root of candidates) {
    try {
      await fs.access(root)
      return path.join(root, '0i0-workspace')
    } catch {
      // Try the next drive.
    }
  }

  throw new Error('没有可用的工作目录')
}

export async function resolveDesktopPath(
  input: unknown,
  environment: NodeJS.ProcessEnv = process.env,
  options: DesktopPathOptions = {},
): Promise<string> {
  const rawValue = String(input ?? '').trim()
  const fallbackRoot =
    options.defaultRoot?.trim() ||
    (await desktopWorkspaceRoot(environment, options.allowedCDriveRoots))
  const defaultIsDesktop =
    path.basename(path.resolve(fallbackRoot)).toLowerCase() === 'desktop'
  // The model commonly writes relative desktop paths as
  // "桌面/文件名" or "Desktop/文件名". Treat that prefix as the desktop root
  // itself instead of creating a nested Desktop\桌面 directory.
  const value = defaultIsDesktop
    ? rawValue.replace(/^(?:桌面|desktop)[\\/]+/i, '')
    : rawValue
  const target = path.isAbsolute(value)
    ? path.resolve(value)
    : path.resolve(fallbackRoot, value)
  await assertResolvedDesktopPathAllowed(
    target,
    options.allowedCDriveRoots,
  )
  return target
}
