import type {
  CloseBehavior,
  LoginItemState,
} from '@/types/app-settings'

/**
 * window.appSettings（主进程设置补全 API）的可选调用封装。
 *
 * 浏览器预览等无 preload 环境下 API 不存在：函数返回 null 表示
 * 「接口未就绪」，调用方只保存本机偏好并如实提示，不假装已生效；
 * 接口存在但失败时抛错，由调用方回滚开关并提示。
 *
 * 托盘状态拆成两个本机偏好：showTrayIcon 直接对应主进程
 * getTrayVisible/setTrayVisible；minimizeToTray（点最小化收进托盘）
 * 经 setMinimizeToTray 同步推送主进程，主窗 minimize 事件按此 hide，
 * 托盘不可见时主进程不 hide（防无路可回）。
 */

export interface TrayState {
  showTrayIcon: boolean
  minimizeToTray?: boolean
}

function api() {
  return typeof window !== 'undefined' ? window.appSettings : undefined
}

/** 主进程设置 API 是否就绪（桌面客户端） */
export function hasAppSettingsApi(): boolean {
  return Boolean(api())
}

/** 读取开机自启真实状态（含是否支持）；接口未就绪返回 null */
export async function readLoginItem(): Promise<LoginItemState | null> {
  const target = api()
  if (!target?.getLoginItem) return null
  return target.getLoginItem()
}

/** 设置开机自启；接口未就绪返回 null，失败抛错，成功返回实际状态 */
export async function writeLaunchAtLogin(
  enabled: boolean,
): Promise<boolean | null> {
  const target = api()
  if (!target?.setLoginItem) return null
  const result = await target.setLoginItem({ openAtLogin: enabled })
  if (!result.ok) {
    throw new Error(result.error || '开机自启设置失败')
  }
  return result.openAtLogin
}

/** 读取托盘图标状态；接口未就绪返回 null */
export async function readTrayState(): Promise<TrayState | null> {
  const target = api()
  if (!target?.getTrayVisible) return null
  const { visible } = await target.getTrayVisible()
  return { showTrayIcon: Boolean(visible) }
}

/**
 * 更新托盘状态：showTrayIcon 与 minimizeToTray 都同步主进程
 * （见文件头说明）。接口未就绪返回 null；旧主进程缺
 * setMinimizeToTray 时只同步托盘图标，不假装最小化已生效——
 * 调用方仍保存本机偏好，新主进程启动后经 useSettings 推送补上。
 */
export async function writeTrayState(
  patch: Partial<TrayState>,
): Promise<TrayState | null> {
  const target = api()
  if (!target?.setTrayVisible && !target?.setMinimizeToTray) return null
  let showTrayIcon = patch.showTrayIcon
  if (typeof patch.showTrayIcon === 'boolean' && target.setTrayVisible) {
    const { visible } = await target.setTrayVisible(patch.showTrayIcon)
    showTrayIcon = Boolean(visible)
  }
  if (typeof patch.minimizeToTray === 'boolean') {
    target.setMinimizeToTray?.(patch.minimizeToTray)
  }
  return {
    showTrayIcon: showTrayIcon ?? true,
    minimizeToTray: patch.minimizeToTray,
  }
}

/** 把「最小化到托盘」同步给主进程；接口未就绪返回 null */
export async function syncMinimizeToTray(
  enabled: boolean,
): Promise<boolean | null> {
  const target = api()
  if (!target?.setMinimizeToTray) return null
  target.setMinimizeToTray(enabled)
  return true
}

/** 把关闭行为同步给主进程；接口未就绪返回 null */
export async function syncCloseBehavior(
  behavior: CloseBehavior,
): Promise<boolean | null> {
  const target = api()
  if (!target?.setCloseBehavior) return null
  target.setCloseBehavior(behavior)
  return true
}

/** 缓存大小（字节）；接口未就绪或统计失败返回 null（显示「未知」） */
export async function readCacheSize(): Promise<number | null> {
  const target = api()
  if (!target?.getCacheSize) return null
  const { bytes, error } = await target.getCacheSize()
  if (error || typeof bytes !== 'number' || !Number.isFinite(bytes)) {
    return null
  }
  return Math.max(0, bytes)
}

/** 打开应用数据目录；接口未就绪返回 null，失败抛错带原因 */
export async function openDataDirectory(): Promise<boolean | null> {
  const target = api()
  if (!target?.openUserDataDirectory) return null
  const result = await target.openUserDataDirectory()
  if (!result.ok) {
    throw new Error(result.error || '打开数据目录失败')
  }
  return true
}

/** 读取保持唤醒 / 全局快捷键真实状态；接口未就绪返回 null */
export async function readAppBehavior() {
  const target = api()
  if (!target?.getAppBehavior) return null
  return target.getAppBehavior()
}

/** 开关保持唤醒；接口未就绪返回 null，失败抛错 */
export async function writeKeepAwake(
  enabled: boolean,
): Promise<boolean | null> {
  const target = api()
  if (!target?.setKeepAwake) return null
  const result = await target.setKeepAwake(enabled)
  if (!result.ok) throw new Error(result.error || '保持唤醒设置失败')
  return result.keepAwake
}

/** 开关全局快捷键；接口未就绪返回 null，组合被占用等失败抛错 */
export async function writeGlobalShortcut(
  enabled: boolean,
): Promise<boolean | null> {
  const target = api()
  if (!target?.setGlobalShortcut) return null
  const result = await target.setGlobalShortcut(enabled)
  if (!result.ok) {
    throw new Error(result.error || '全局快捷键注册失败，可能已被其它程序占用')
  }
  return result.globalShortcut
}
