import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  Bot,
  CheckCheck,
  Coins,
  Inbox,
  MessageCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { AppPageShell } from '@/layout'
import {
  selectUnreadCount,
  useNotificationStore,
  type NotificationItem,
} from '@/stores/notificationStore'
import { cn } from '@/lib/utils'
import { EmptyState, LoginRequiredState } from '@/components/ui/empty-state'
import { RowListSkeleton } from '@/components/ui/skeleton'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'

type NotificationFilter = 'all' | 'model' | 'system'

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'model', label: '模型消息' },
  { value: 'system', label: '系统通知' },
]

function isModelNotification(item: NotificationItem): boolean {
  return item.type === 'dialogue' || item.type === 'agent'
}

function formatNotificationTime(time: number): string {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return date.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function NotificationIcon({ item }: { item: NotificationItem }) {
  if (item.icon) {
    return (
      <img
        src={item.icon}
        alt=""
        className="size-10 shrink-0 rounded-xl object-cover"
      />
    )
  }
  const Icon =
    item.type === 'recharge'
      ? Coins
      : isModelNotification(item)
        ? Bot
        : Bell
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent-text)">
      <Icon className="size-[18px]" strokeWidth={1.8} />
    </span>
  )
}

/** 模型主动消息与系统通知共用同一个消息列表。 */
export default function NotificationsPage() {
  const navigate = useNavigate()
  const isLoggedIn = useAuthStore(selectIsLoggedIn)
  const notifications = useNotificationStore((state) => state.notifications)
  const loading = useNotificationStore((state) => state.loading)
  const unreadCount = useNotificationStore(selectUnreadCount)
  const fetchNotifications = useNotificationStore(
    (state) => state.fetchNotifications,
  )
  const markRead = useNotificationStore((state) => state.markRead)
  const markAllRead = useNotificationStore((state) => state.markAllRead)
  const [filter, setFilter] = useState<NotificationFilter>('all')

  const refreshNotifications = () => {
    if (!isLoggedIn) return
    void fetchNotifications()
  }

  useEffect(() => {
    if (!isLoggedIn) return
    void fetchNotifications()
  }, [fetchNotifications, isLoggedIn])

  // 消息列表本身就是已阅入口：打开页面或页面停留期间收到新消息，
  // 都同步清除左下角角标；列表和历史消息仍然保留。
  useEffect(() => {
    if (isLoggedIn && unreadCount > 0) markAllRead()
  }, [isLoggedIn, markAllRead, unreadCount])

  const counts = useMemo(
    () => ({
      all: notifications.length,
      model: notifications.filter(isModelNotification).length,
      system: notifications.filter((item) => !isModelNotification(item))
        .length,
    }),
    [notifications],
  )

  const visibleNotifications = useMemo(
    () =>
      notifications.filter((item) => {
        if (filter === 'model') return isModelNotification(item)
        if (filter === 'system') return !isModelNotification(item)
        return true
      }),
    [filter, notifications],
  )

  const openNotification = (item: NotificationItem) => {
    markRead(item.id)
    if (!item.route) return
    if (item.conversationId) {
      const target = new URL(item.route, window.location.origin)
      target.searchParams.set('uuid', item.conversationId)
      navigate(`${target.pathname}${target.search}${target.hash}`)
      return
    }
    navigate(item.route)
  }

  return (
    <AppPageShell
      title="消息通知"
      description="模型主动联系、剧情更新与系统消息都会汇总到这里"
      icon={Bell}
    >
      <div className="workspace-canvas">
        <section className="overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_18px_48px_-36px_color-mix(in_srgb,var(--color-text-primary)_35%,transparent)]">
          <header className="border-b border-(--color-border) px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-(--color-text-primary)">
                    消息中心
                  </h2>
                  {isLoggedIn && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[10px] font-medium text-(--color-accent-text)">
                      <CheckCheck className="size-3" />
                      已阅后清除角标
                    </span>
                  )}
                </div>
                {isLoggedIn && (
                  <p className="mt-1 text-[11.5px] text-(--color-text-secondary)">
                    {counts.model} 条模型消息 · {counts.system} 条系统通知
                  </p>
                )}
              </div>
              {isLoggedIn && (
                <button
                  type="button"
                  onClick={refreshNotifications}
                  disabled={loading}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary) disabled:cursor-wait disabled:opacity-50"
                >
                  <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
                  刷新
                </button>
              )}
            </div>

            {isLoggedIn && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {FILTERS.map((item) => {
                const active = filter === item.value
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setFilter(item.value)}
                    className={cn(
                      'flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11.5px] transition-colors',
                      active
                        ? 'bg-(--color-sidebar-active-bg) font-medium text-(--color-accent-text)'
                        : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)',
                    )}
                  >
                    {item.label}
                    <span className="tabular-nums opacity-65">
                      {counts[item.value]}
                    </span>
                  </button>
                )
              })}
            </div>
            )}
          </header>

          {!isLoggedIn ? (
            <LoginRequiredState />
          ) : loading && notifications.length === 0 ? (
            <RowListSkeleton count={6} className="divide-y divide-(--color-border)" />
          ) : visibleNotifications.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title={filter === 'all' ? '暂无消息通知' : '这个分类里还没有消息'}
              description="模型主动发送消息后，会在这里实时出现"
              className="min-h-64"
            />
          ) : (
            <div className="divide-y divide-(--color-border)">
              {visibleNotifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openNotification(item)}
                  className={cn(
                    'group flex w-full items-start gap-3.5 px-5 py-4 text-left transition-colors hover:bg-(--color-sidebar-hover)/55',
                    !item.read && 'bg-(--color-accent)/[0.035]',
                  )}
                >
                  <NotificationIcon item={item} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <strong className="truncate text-[13px] font-medium text-(--color-text-primary)">
                            {item.title}
                          </strong>
                          {isModelNotification(item) && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-(--color-accent)/10 px-1.5 py-0.5 text-[9.5px] text-(--color-accent-text)">
                              <Sparkles className="size-2.5" />
                              模型消息
                            </span>
                          )}
                        </span>
                        <span className="mt-1.5 block whitespace-pre-wrap break-words text-[12px] leading-5 text-(--color-text-secondary)">
                          {item.desc}
                        </span>
                      </span>
                      <time
                        dateTime={new Date(item.time).toISOString()}
                        className="shrink-0 pt-0.5 text-[10.5px] tabular-nums text-(--color-text-muted)"
                      >
                        {formatNotificationTime(item.time)}
                      </time>
                    </span>
                    {item.route && (
                      <span className="mt-2 inline-flex items-center gap-1 text-[10.5px] text-(--color-accent-text) opacity-0 transition-opacity group-hover:opacity-100">
                        <MessageCircle className="size-3" />
                        查看对应会话
                      </span>
                    )}
                  </span>
                  {!item.read && (
                    <span
                      className="mt-2 size-1.5 shrink-0 rounded-full bg-(--color-accent)"
                      aria-label="未读"
                    />
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppPageShell>
  )
}
