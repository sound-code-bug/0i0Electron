import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  BellOff,
  Laptop,
} from 'lucide-react'
import { readNotificationSettings } from '@/services/notification'
import { AppPageShell } from '@/layout'
import {
  selectUnreadCount,
  useNotificationStore,
} from '@/stores/notificationStore'

/** 消息通知中心：只展示服务端和实时通道下发的通知。 */
export default function NotificationsPage() {
  const navigate = useNavigate()
  const notifications = useNotificationStore((state) => state.notifications)
  const notificationLoading = useNotificationStore((state) => state.loading)
  const unreadCount = useNotificationStore(selectUnreadCount)
  const fetchNotifications = useNotificationStore(
    (state) => state.fetchNotifications,
  )
  const [supported, setSupported] = useState<boolean | null>(null)
  const [settings, setSettings] = useState(readNotificationSettings)
  const isDesktop = typeof window !== 'undefined' && !!window.notify

  /** 刷新支持状态与设置 */
  const refresh = useCallback(() => {
    setSettings(readNotificationSettings())
    if (window.notify) {
      window.notify.isSupported().then((ok) => setSupported(ok)).catch(() => setSupported(false))
    } else {
      setSupported(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    void fetchNotifications()
  }, [fetchNotifications, refresh])

  return (
    <AppPageShell
      title="消息通知"
      description={isDesktop ? '桌面端原生系统通知，兼容 Windows / macOS' : '浏览器环境，已降级为应用内弹窗'}
      icon={Bell}
    >
      <div className="workspace-canvas">
        <section className="mb-4 overflow-hidden rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary)">
          <div className="flex items-center justify-between border-b border-(--color-border) px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-(--color-text-primary)">
                消息中心
              </h2>
              <p className="mt-0.5 text-[11px] text-(--color-text-secondary)">
                {unreadCount} 条未读，通知会通过 WebSocket 实时更新
              </p>
            </div>
            <button
              type="button"
              className="cursor-pointer text-[11px] text-(--color-accent)"
              onClick={() => void fetchNotifications()}
            >
              刷新
            </button>
          </div>
          {notificationLoading && notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-(--color-text-secondary)">
              加载中…
            </p>
          ) : notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-(--color-text-secondary)">
              暂无通知
            </p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              {notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    useNotificationStore.getState().markRead(item.id)
                    if (item.route) {
                      navigate(
                        item.conversationId
                          ? `${item.route}?conv=${encodeURIComponent(item.conversationId)}`
                          : item.route,
                      )
                    }
                  }}
                  className="flex w-full items-start gap-3 border-b border-(--color-border) px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-(--color-surface-muted)"
                >
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      item.read ? 'bg-(--color-border)' : 'bg-(--color-accent)'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <strong className="truncate text-xs font-medium text-(--color-text-primary)">
                        {item.title}
                      </strong>
                      <span className="ml-auto shrink-0 text-[10px] text-(--color-text-secondary)">
                        {new Date(item.time).toLocaleString('zh-CN')}
                      </span>
                    </span>
                    <span className="mt-1 block line-clamp-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
                      {item.desc}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 状态概览 */}
        <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4">
          <div className="flex items-center gap-2 text-[11px] text-(--color-text-secondary)">
            <Laptop className="size-3.5" />
            平台 / 系统通知
          </div>
          <div className="mt-1.5 text-sm font-medium text-(--color-text-primary)">
            {supported === null ? '检测中…' : supported ? '支持原生通知' : '不支持（应用内弹窗）'}
          </div>
        </div>
        <div className="rounded-[10px] border border-(--color-border) bg-(--color-bg-secondary) p-4">
          <div className="flex items-center gap-2 text-[11px] text-(--color-text-secondary)">
            {settings.notifications ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
            通知总开关 / 提示音
          </div>
          <div className="mt-1.5 text-sm font-medium text-(--color-text-primary)">
            {settings.notifications ? '已开启' : '已关闭'} · 提示音{settings.sound ? '开' : '关'}
          </div>
        </div>
        </div>

      </div>
    </AppPageShell>
  )
}
