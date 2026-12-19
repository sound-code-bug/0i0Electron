import { BrowserWindow, ipcMain } from 'electron'

/**
 * 账号资料跨窗口同步。
 *
 * 设置窗口和聊天主窗口是两个独立的 BrowserWindow，各自持有自己的
 * authStore。只在一个窗口里 setUserInfo，另一个窗口要等下次路由刷新
 * 才会看到新昵称/头像。这里由保存资料的窗口把完整用户信息交给主进程，
 * 转发给其他窗口，让两边同时更新。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 广播用户资料变更：由渲染层调用，主进程转发给除发送者外的所有窗口。 */
export function broadcastUserProfile(
  senderId: number,
  profile: Record<string, unknown>,
): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed() || window.webContents.id === senderId) continue
    window.webContents.send('auth:user-profile:changed', profile)
  }
}

export function registerUserProfileSyncHandlers(): void {
  ipcMain.handle('auth:user-profile:sync', async (event, profile: unknown) => {
    if (!isRecord(profile)) return { ok: false }
    broadcastUserProfile(event.sender.id, profile)
    return { ok: true }
  })
}
