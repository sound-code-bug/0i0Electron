import {
  BrowserWindow,
  Notification as ElectronNotification,
  ipcMain,
  nativeImage,
} from 'electron'

export interface DesktopNotificationPayload {
  title: string
  body: string
  source?: string
  route?: string
  conversationId?: string
  agentId?: number
  icon?: string
  silent?: boolean
  timeoutType?: 'default' | 'never'
}

interface RegisterOptions {
  getWindow: () => BrowserWindow | null
  showWindow: () => void
  iconPath: string
  onUnreadCountChange: (count: number) => void
}

export function normalizeDesktopNotificationPayload(
  raw: unknown,
): DesktopNotificationPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string'
    ? value.title.trim().slice(0, 120)
    : ''
  if (!title) return null

  const route = typeof value.route === 'string' && value.route.startsWith('/')
    ? value.route.slice(0, 500)
    : undefined
  const timeoutType = value.timeoutType === 'never' ? 'never' : 'default'

  return {
    title,
    body: typeof value.body === 'string'
      ? value.body.trim().slice(0, 1000)
      : '',
    source: typeof value.source === 'string'
      ? value.source.trim().slice(0, 120)
      : undefined,
    route,
    conversationId:
      typeof value.conversationId === 'string'
      && value.conversationId.trim()
        ? value.conversationId.trim().slice(0, 100)
        : undefined,
    agentId:
      typeof value.agentId === 'number' && value.agentId > 0
        ? value.agentId
        : undefined,
    icon: typeof value.icon === 'string' ? value.icon : undefined,
    silent: Boolean(value.silent),
    timeoutType,
  }
}

export function registerNotificationHandlers({
  getWindow,
  showWindow,
  iconPath,
  onUnreadCountChange,
}: RegisterOptions) {
  const fallbackIcon = nativeImage.createFromPath(iconPath)

  const showNotification = (raw: unknown) => {
    const payload = normalizeDesktopNotificationPayload(raw)
    if (!payload) {
      return { ok: false, code: 'error', message: '通知内容不完整' }
    }
    if (!ElectronNotification.isSupported()) {
      return { ok: false, code: 'unsupported', message: '当前系统不支持桌面通知' }
    }

    const notificationIcon =
      payload.icon?.startsWith('data:image/')
        ? nativeImage.createFromDataURL(payload.icon)
        : fallbackIcon

    const notification = new ElectronNotification({
      title: payload.title,
      body: payload.body,
      subtitle: payload.source,
      icon: notificationIcon.isEmpty() ? undefined : notificationIcon,
      silent: payload.silent,
      timeoutType: payload.timeoutType,
    })

    notification.once('click', () => {
      showWindow()
      getWindow()?.webContents.send('notification:clicked', payload)
    })
    notification.show()
    return { ok: true, code: 'shown' }
  }

  ipcMain.handle('notify:is-supported', () =>
    ElectronNotification.isSupported(),
  )
  ipcMain.handle('notify:show', (_event, payload: unknown) =>
    showNotification(payload),
  )
  ipcMain.on('notify:incoming', (_event, payload: unknown) => {
    showNotification(payload)
  })
  ipcMain.on('notify:set-unread-count', (_event, count: unknown) => {
    const unreadCount = Math.max(0, Math.min(9999, Number(count) || 0))
    onUnreadCountChange(unreadCount)
  })
}
