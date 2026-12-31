import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/api/client-notifications'
import { attachUrl } from '@/utils/attach'
import { ensureTokenHydrated, getToken } from '@/utils/request'

/** 通知类型（与图标/配色映射） */
export type NotificationType = 'system' | 'dialogue' | 'recharge' | 'agent'

export interface NotificationItem {
  id: string
  type: NotificationType
  title: string
  desc: string
  /** 通知产生时间戳（ms） */
  time: number
  read: boolean
  /** 点击通知后跳转的路由 */
  route?: string
  /** 关联会话 uuid（点击跳转 /dialogue 并打开对应聊天记录） */
  conversationId?: string
  /** 来源 Agent id */
  agentId?: number
  /** 等待用户处理的交互请求 ID */
  interactionId?: string
  /** 角色头像（dataURL 或可访问 URL，通知中心 / 弹窗展示用） */
  icon?: string
}

/** 通知中心最大保留条数（超出丢弃最旧） */
const MAX_NOTIFICATIONS = 50

/** localStorage 存储键 */
const NOTIFICATION_KEY = 'app:notifications'

/** 服务端通知与本地通知去重键（同一次事件两边各有一条记录）。 */
function notificationKey(item: NotificationItem): string {
  return [
    item.type,
    item.desc,
    item.route ?? '',
    item.conversationId ?? '',
  ].join('|')
}

/** 本地主动消息和服务端回推可能相差几秒，同内容短时间内只保留一条。 */
const CONTENT_DEDUPE_WINDOW = 2 * 60_000

function mergeRecentDuplicates(items: NotificationItem[]): NotificationItem[] {
  const sorted = [...items].sort((a, b) => b.time - a.time)
  const merged: NotificationItem[] = []
  for (const item of sorted) {
    const duplicate = merged.find(
      (candidate) =>
        notificationKey(candidate) === notificationKey(item) &&
        Math.abs(candidate.time - item.time) <= CONTENT_DEDUPE_WINDOW,
    )
    if (!duplicate) {
      merged.push(item)
      continue
    }
    duplicate.title =
      item.title.length > duplicate.title.length ? item.title : duplicate.title
    duplicate.time = Math.max(duplicate.time, item.time)
    duplicate.read = duplicate.read && item.read
    duplicate.icon ||= item.icon
    duplicate.agentId ||= item.agentId
  }
  return merged
}

interface NotificationState {
  /** 通知列表（新 → 旧） */
  notifications: NotificationItem[]
  /** 服务端未读数（null = 尚未从服务端同步，此时用本地列表派生） */
  unreadCount: number | null
  /** 是否正在从服务端拉取列表 */
  loading: boolean
  /** 是否已成功从服务端同步过一次 */
  loaded: boolean
  /** 新增一条通知（自动置顶、标记未读、超限丢弃最旧） */
  addNotification: (
    n: Omit<NotificationItem, 'id' | 'time' | 'read'> & { time?: number },
  ) => void
  /** 标记单条已读 */
  markRead: (id: string) => void
  /** 一键全读 */
  markAllRead: () => void
  /** 本地将某个会话关联的通知标记为已读（服务端由主动消息 ack 同步） */
  markConversationRead: (conversationId: string) => void
  /** 从服务端拉取通知列表（成功时整体替换本地列表与未读数） */
  fetchNotifications: () => Promise<void>
  /** 拉取服务端未读数（侧边栏角标轻量同步） */
  fetchUnreadCount: () => Promise<void>
}

/** 全局通知中心 store：持久化到 localStorage，侧边栏角标 / 通知弹窗共用 */
export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      notifications: [],
      unreadCount: null,
      loading: false,
      loaded: false,
      addNotification: (n) =>
        set((state) => {
          const item: NotificationItem = {
            ...n,
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            time: n.time ?? Date.now(),
            read: false,
          }
          const duplicate = state.notifications.find(
            (candidate) =>
              notificationKey(candidate) === notificationKey(item) &&
              Math.abs(candidate.time - item.time) <= CONTENT_DEDUPE_WINDOW,
          )
          return {
            notifications: duplicate
              ? [
                  {
                    ...duplicate,
                    title:
                      item.title.length > duplicate.title.length
                        ? item.title
                        : duplicate.title,
                    time: item.time,
                    read: false,
                    icon: duplicate.icon || item.icon,
                    agentId: duplicate.agentId || item.agentId,
                  },
                  ...state.notifications.filter(
                    (candidate) => candidate.id !== duplicate.id,
                  ),
                ].slice(0, MAX_NOTIFICATIONS)
              : [item, ...state.notifications].slice(0, MAX_NOTIFICATIONS),
            unreadCount: state.unreadCount !== null ? state.unreadCount + 1 : state.unreadCount,
          }
        }),
      markRead: (id) => {
        // 未登录不发服务端请求（避免游客 401）；本地乐观更新照常。
        // 服务端同步失败静默，下次拉取时自愈。
        if (getToken()) void markNotificationRead(id).catch(() => {})
        set((state) => {
          const target = state.notifications.find((n) => n.id === id)
          const wasUnread = !!target && !target.read
          return {
            notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
            unreadCount:
              state.unreadCount !== null && wasUnread ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
          }
        })
      },
      markAllRead: () => {
        // 未登录不发服务端请求（避免游客 401）；本地乐观更新照常。
        if (getToken()) void markAllNotificationsRead().catch(() => {})
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
          unreadCount: state.unreadCount !== null ? 0 : state.unreadCount,
        }))
      },
      markConversationRead: (conversationId) => {
        if (!conversationId) return
        set((state) => {
          let readCount = 0
          const notifications = state.notifications.map((item) => {
            if (item.conversationId !== conversationId || item.read) return item
            readCount += 1
            return { ...item, read: true }
          })
          return {
            notifications,
            unreadCount:
              state.unreadCount !== null
                ? Math.max(0, state.unreadCount - readCount)
                : state.unreadCount,
          }
        })
      },
      fetchNotifications: async () => {
        // 未登录直接返回，不发请求、不进 loading 态。
        // 先等 token 水合，避免已登录用户启动瞬间被误判为游客。
        await ensureTokenHydrated()
        if (!getToken()) {
          set({ loading: false })
          return
        }
        set({ loading: true })
        try {
          const res = await getNotifications(50)
          if (res.status === 200 && res.data?.list) {
            const serverItems: NotificationItem[] = res.data.list.map((n) => ({
                id: String(n.id),
                type: n.type,
                title: n.title,
                desc: n.desc,
                time: n.time,
                read: n.read,
                route: n.route ?? undefined,
                conversationId: n.conversation_uuid ?? undefined,
                agentId: n.agent_id ?? undefined,
                icon: n.agent_icon ? attachUrl(n.agent_icon) : undefined,
              }))
            set((state) => {
              const serverKeys = new Set(serverItems.map(notificationKey))
              const localOnly = state.notifications
                .filter((item) => !serverKeys.has(notificationKey(item)))
                // 对话 / 角色类通知以服务端为唯一来源：服务端删掉之后，
                // 本地这条不能靠「本地独有」一直留着，否则消息中心永远多一条
                // 点进去是空的记录。只保留刚写入、服务端还没收录的那两分钟。
                .filter(
                  (item) =>
                    (item.type !== 'dialogue' && item.type !== 'agent') ||
                    Date.now() - item.time < CONTENT_DEDUPE_WINDOW,
                )
              const notifications = mergeRecentDuplicates([
                ...serverItems,
                ...localOnly,
              ])
              return {
                notifications: notifications.slice(0, MAX_NOTIFICATIONS),
                unreadCount:
                  res.data.unread_count +
                  localOnly.filter((item) => !item.read).length,
                loaded: true,
              }
            })
          }
        } catch {
          // 离线 / 接口失败：保留本地数据，下次打开弹窗时重试
        } finally {
          set({ loading: false })
        }
      },
      fetchUnreadCount: async () => {
        // 未登录直接返回，不发请求（角标由 layout 按登录态隐藏）。
        await ensureTokenHydrated()
        if (!getToken()) return
        try {
          const res = await getUnreadCount()
          if (res.status === 200) {
            set({ unreadCount: res.data.unread_count })
          }
        } catch {
          // 静默失败，角标沿用本地派生值
        }
      },
    }),
    {
      name: NOTIFICATION_KEY,
      // 只持久化列表，函数不落盘
      partialize: (state) => ({ notifications: state.notifications }),
    },
  ),
)

/** 未读数量选择器（供角标 / 弹窗标题使用） */
export function selectUnreadCount(state: NotificationState): number {
  return state.unreadCount ?? state.notifications.filter((n) => !n.read).length
}
