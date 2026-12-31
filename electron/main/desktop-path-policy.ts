import fs from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export type DesktopPathOptions = {
  allowedCDriveRoots?: string[]
  defaultRoot?: string
  /** 当前用户主目录，默认 os.homedir()；仅用于解析占位用户名路径和测试。 */
  homeDirectory?: string
  /** 写操作（落盘 / 启动外部程序）传 true，会额外拦截系统与凭据目录。 */
  forWrite?: boolean
}

/**
 * 模型常把用户显示名或示例里的占位符当成 Windows 账户名，
 * 拼出 C:\Users\用户\Desktop、C:\Users\用户名\Documents、C:\Users\user3077\... 这类
 * 实际不存在的路径。这里只替换明确的占位账户名，真实存在的其他用户目录不动。
 */
function isPlaceholderWindowsProfileName(name: string): boolean {
  const normalized = name.trim().toLowerCase()
  if (!normalized) return true
  if (/^[<{].*[>}]$/.test(normalized)) return true
  return /^(?:用户\d*|使用者|用户名\d*|你的用户名|本机用户|系统用户|user(?:_?name)?\d*|your[_-]?(?:user)?_?name|xxx+|测试用户|testuser)$/i.test(
    normalized,
  )
}

export function normalizeWindowsUserPlaceholder(
  value: string,
  homeDirectory: string = os.homedir(),
  desktopRoot?: string,
): string {
  const input = String(value ?? '').trim()
  const match = /^([a-zA-Z]:[\\/]+Users[\\/]+)([^\\/]+)(?:[\\/]+(.*))?$/i.exec(
    input,
  )
  if (!match) return input
  const profileName = match[2]
  const rest = match[3] ?? ''
  const home = path.resolve(homeDirectory)
  const homeName = path.basename(home)
  if (profileName.toLowerCase() === homeName.toLowerCase()) return input
  if (!isPlaceholderWindowsProfileName(profileName)) return input

  if (desktopRoot && /^Desktop(?:[\\/]+.*)?$/i.test(rest)) {
    const subPath = rest.replace(/^Desktop[\\/]*/i, '')
    return subPath ? path.join(path.resolve(desktopRoot), subPath) : path.resolve(desktopRoot)
  }
  return rest ? path.join(home, rest) : home
}

/** 展开模型常见的 Windows 路径写法；未知变量保持原样，由文件系统准确报错。 */
export function expandDesktopPathInput(
  input: string,
  environment: NodeJS.ProcessEnv = process.env,
  homeDirectory: string = os.homedir(),
): string {
  const readEnv = (name: string): string => {
    if (environment[name] !== undefined) return String(environment[name])
    const key = Object.keys(environment).find(
      (item) => item.toLowerCase() === name.toLowerCase(),
    )
    return key ? String(environment[key] ?? '') : ''
  }

  let value = String(input ?? '').trim()
  value = value.replace(/%([^%]+)%/g, (match, name: string) => {
    const resolved = readEnv(name.trim())
    return resolved || match
  })
  value = value.replace(
    /\$env:([A-Za-z_][A-Za-z0-9_]*)/gi,
    (match, name: string) => readEnv(name) || match,
  )
  if (value === '~') return homeDirectory
  if (/^~[\\/]/.test(value)) {
    return path.join(homeDirectory, value.slice(2))
  }
  return value
}

function readEnvironmentValue(name: string): string {
  if (process.env[name] !== undefined) return String(process.env[name])
  const key = Object.keys(process.env).find(
    (item) => item.toLowerCase() === name.toLowerCase(),
  )
  return key ? String(process.env[key] ?? '') : ''
}

/**
 * 写操作禁止进入的系统目录。
 *
 * 用户内容写在哪里由用户逐次审批决定；系统目录是唯一的产品级硬边界。
 */
function sensitiveWriteRoots(): string[] {
  const windowsRoot = readEnvironmentValue('SystemRoot') || 'C:\\Windows'
  const programFiles = readEnvironmentValue('ProgramFiles') || 'C:\\Program Files'
  const programFilesX86 =
    readEnvironmentValue('ProgramFiles(x86)') || 'C:\\Program Files (x86)'
  const programData =
    readEnvironmentValue('ProgramData') || 'C:\\ProgramData'

  const roots = [
    windowsRoot,
    programFiles,
    programFilesX86,
    readEnvironmentValue('ProgramW6432'),
    programData,
    'C:\\Recovery',
    'C:\\Boot',
    'C:\\System Volume Information',
    'C:\\$Recycle.Bin',
    'C:\\Windows.old',
  ]

  return roots.filter((item): item is string => Boolean(item && item.trim()))
}

/**
 * 读操作同样只禁止系统目录。用户文件、应用数据和浏览器配置均属于
 * “允许访问电脑”的范围，是否读取由会话总开关控制。
 */
function sensitiveReadRoots(): string[] {
  const windowsRoot = readEnvironmentValue('SystemRoot') || 'C:\\Windows'
  const programFiles = readEnvironmentValue('ProgramFiles') || 'C:\\Program Files'
  const programFilesX86 =
    readEnvironmentValue('ProgramFiles(x86)') || 'C:\\Program Files (x86)'
  const programData =
    readEnvironmentValue('ProgramData') || 'C:\\ProgramData'

  return [
    windowsRoot,
    programFiles,
    programFilesX86,
    readEnvironmentValue('ProgramW6432'),
    programData,
    'C:\\Recovery',
    'C:\\Boot',
    'C:\\System Volume Information',
    'C:\\$Recycle.Bin',
    'C:\\Windows.old',
  ].filter((item): item is string => Boolean(item && item.trim()))
}

export function matchedSensitiveReadRoot(target: string): string {
  const value = String(target ?? '').trim()
  if (!value) return ''
  for (const root of sensitiveReadRoots()) {
    if (isSameOrInsidePath(value, root)) return root
  }
  return ''
}

function comparablePath(target: string): string {
  const resolved = path
    .resolve(target)
    .replace(/[\\/]+/g, '\\')
    .replace(/\\+$/, '')
  // Windows 路径大小写不敏感，其余平台保持原样。
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function isSameOrInsidePath(target: string, root: string): boolean {
  const child = comparablePath(target)
  const parent = comparablePath(root)
  if (!parent) return false
  if (child === parent) return true
  const separator = process.platform === 'win32' ? '\\' : '/'
  return child.startsWith(`${parent}${separator}`)
}

/**
 * 返回命中的敏感目录；未命中返回 ''。仅用于写操作。
 */
export function matchedSensitiveWriteRoot(target: string): string {
  const value = String(target ?? '').trim()
  if (!value) return ''
  for (const root of sensitiveWriteRoots()) {
    if (isSameOrInsidePath(value, root)) return root
  }
  return ''
}

/**
 * 模型产出文件的日期目录名：YYYYMMDD，例如 20260101。
 *
 * 按「本机当天」分文件夹，用户找模型生成的文件时只要看当天那一层。
 * 用本机时间而不是 UTC，避免出现「晚上 8 点生成的文件跑到前一天目录」。
 */
export function modelOutputDateStamp(now: Date = new Date()): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('')
}

/**
 * 模型创建文件的统一目录：<安装目录 / 开发目录>/file/<YYYYMMDD>。
 *
 * 开发时 installationRoot 为项目根目录（如 H:\0i0\0i0Electron），
 * 打包后为 exe 所在目录；与 soul / skill 目录取的是同一个根。
 * 例如 file/20260101/ 下放当天生成的所有文件。
 */
export function modelOutputDirectory(
  installationRoot: string,
  now: Date = new Date(),
): string {
  return path.join(installationRoot, 'file', modelOutputDateStamp(now))
}

/**
 * 模型生成图片的日期目录：<安装目录 / 开发目录>/images/<YYYYMMDD>。
 *
 * 与 file/YYYYMMDD 并排：file 放模型写出来的文本/文档，images 专门放
 * 模型生成的图片。模型想「再看一眼自己刚画的那张」时按这个规律找，
 * 同一张图也能被 desktop_read_file 以多模态方式读回。
 */
export function modelImageDirectory(
  installationRoot: string,
  now: Date = new Date(),
): string {
  return path.join(installationRoot, 'images', modelOutputDateStamp(now))
}

/** 判断 target 是否等于 root 或位于 root 内部。 */
export function isPathInside(target: string, root: string): boolean {
  return isSameOrInsidePath(target, root)
}

/**
 * 路径策略：除 Windows 自身 ACL 之外不再做产品级读写白名单。
 *
 * 产品定位是「把当前 Windows 用户能操作的权限全部交给 0i0」：
 * - 本地磁盘、映射盘、UNC 网络路径都允许；
 * - 读写是否成功由 Windows 用户权限、文件锁和 ACL 决定，
 *   需要管理员的动作（Program Files、System32、HKLM 等）走 run_as_admin 提权；
 * - 这里只负责把相对路径解析成绝对路径，并对「写操作」增加敏感目录黑名单。
 *
 * 读操作（列表、读文件、搜索）仍然允许进入这些目录，避免只读排查被误拦。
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

/** 被阻止文件夹清单所在的设置文件（userData/app-settings.json），主进程启动时注入。 */
let blockedFoldersSettingsFile = ''

export function setBlockedFoldersSettingsFile(file: string): void {
  blockedFoldersSettingsFile = file
}

/** 每次判定现读设置文件，设置页改完立刻生效，不用重启。 */
export function blockedFolders(): string[] {
  if (!blockedFoldersSettingsFile) return []
  try {
    const parsed = JSON.parse(
      readFileSync(blockedFoldersSettingsFile, 'utf8'),
    ) as { blockedFolders?: unknown }
    if (!Array.isArray(parsed.blockedFolders)) return []
    return parsed.blockedFolders.filter(
      (item): item is string =>
        typeof item === 'string' && item.trim().length > 0,
    )
  } catch {
    return []
  }
}

export function matchedBlockedFolder(target: string): string {
  const value = String(target ?? '').trim()
  if (!value) return ''
  for (const root of blockedFolders()) {
    if (isSameOrInsidePath(value, root)) return root
  }
  return ''
}

export function assertDesktopPathAllowed(
  target: string,
  // 保留参数以兼容现有调用；当前不再按目录做读写白名单。
  _allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
  forWrite = false,
): void {
  const value = String(target ?? '').trim()
  if (!value) {
    throw new Error('路径不能为空')
  }
  const blockedFolder = matchedBlockedFolder(value)
  if (blockedFolder) {
    throw new Error(`该文件夹已被阻止访问：${blockedFolder}`)
  }
  if (!forWrite) {
    const blockedRead = matchedSensitiveReadRoot(value)
    if (blockedRead) {
      throw new Error(`禁止访问系统目录：${blockedRead}`)
    }
    return
  }

  const blocked = matchedSensitiveWriteRoot(value)
  if (blocked) {
    throw new Error(
      `该路径受保护，禁止写入：${value}（命中敏感目录 ${blocked}）`,
    )
  }
}

export async function assertResolvedDesktopPathAllowed(
  target: string,
  allowedCDriveRoots: string[] = defaultAllowedCDriveRoots(),
  forWrite = false,
): Promise<void> {
  assertDesktopPathAllowed(target, allowedCDriveRoots, forWrite)

  // 解析符号链接/目录联接，最终是否可读写仍交给系统权限判断。
  let probe = path.resolve(target)
  while (true) {
    try {
      const real = await fs.realpath(probe)
      // 目录联接可能指向受保护目录，写操作再校验一次真实路径。
      assertDesktopPathAllowed(real, allowedCDriveRoots, forWrite)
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
  const homeDirectory = options.homeDirectory ?? os.homedir()
  const expandedValue = expandDesktopPathInput(
    String(input ?? ''),
    environment,
    homeDirectory,
  )
  const rawValue = normalizeWindowsUserPlaceholder(
    expandedValue,
    homeDirectory,
    options.defaultRoot,
  )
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
    options.forWrite === true,
  )
  return target
}
