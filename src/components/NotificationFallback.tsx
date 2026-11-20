import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import { onFallback } from '@/services/notification'
import type { NotifyPayload } from '@/types/notification'
import {
  selectUnreadCount,
  useNotificationStore,
} from '@/stores/notificationStore'

interface FallbackItem extends Omit<NotifyPayload, 'id'> {
  id: number
}

/** 同屏最多展示的兜底弹窗条数（超出丢弃最旧） */
const MAX_VISIBLE = 8

function notificationTarget(
  payload: Pick<NotifyPayload, 'route' | 'conversationId' | 'agentId'>,
): string | null {
  if (!payload.route) return null
  const target = new URL(payload.route, window.location.origin)
  if (
    payload.conversationId &&
    target.pathname.startsWith('/dialogue')
  ) {
    target.searchParams.set('uuid', payload.conversationId)
  } else if (payload.agentId && target.pathname.startsWith('/dialogue')) {
    target.searchParams.set('agent', String(payload.agentId))
  }
  return `${target.pathname}${target.search}${target.hash}`
}

/** 单条兜底弹窗内容 */
function FallbackCard({ item, onClose }: { item: FallbackItem; onClose: (e: React.MouseEvent) => void }) {
  return (
    <div
      className="animate-page-enter pointer-events-auto w-72 overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-xl"
      role="alert"
    >
      <div className="flex items-start gap-3 p-3.5">
        {item.icon ? (
          <img src={item.icon} alt="" className="size-9 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--color-accent)/10 text-(--color-accent)">
            <Bell className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-xs font-medium text-(--color-text-primary)">{item.title}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-(--color-text-secondary)">{item.source}</div>
          <div className="mt-1 line-clamp-2 text-xs leading-relaxed text-(--color-text-primary)">{item.body}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭通知"
          className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

/**
 * 应用内兜底弹窗：
 * - 系统通知不可用 / 浏览器环境时展示应用内弹窗（最多 8 条，多条并列展示）
 * - 订阅系统通知点击事件，实现"点击弹窗跳转路由"
 */
export default function NotificationFallback() {
  const navigate = useNavigate()
  const [items, setItems] = useState<FallbackItem[]>([])
  const idRef = useRef(0)
  const unreadCount = useNotificationStore(selectUnreadCount)

  useEffect(() => {
    window.notify?.setUnreadCount(unreadCount)
  }, [unreadCount])

  useEffect(() => {
    const offFallback = onFallback((payload) => {
      const item: FallbackItem = { ...payload, id: ++idRef.current }
      setItems((prev) => [...prev, item].slice(-MAX_VISIBLE))
      // 一般通知停留 5 秒；等待用户决定的请求保留到点击或手动关闭。
      if (item.timeoutType !== 'never') {
        setTimeout(() => {
          setItems((prev) => prev.filter((i) => i.id !== item.id))
        }, 5000)
      }
    })

    // 桌面端：点击系统通知 → 聚焦窗口并跳转路由（携带会话 id 则自动打开对应聊天）
    const offClicked = window.notify
      ? window.notify.onClicked((payload) => {
          const url = notificationTarget(payload)
          if (url) navigate(url)
        })
      : () => {}

    const onResolved = (event: Event) => {
      const toolCallId = (
        event as CustomEvent<{ toolCallId?: string }>
      ).detail?.toolCallId
      if (!toolCallId) return
      setItems((prev) =>
        prev.filter((item) => item.interactionId !== toolCallId),
      )
    }
    window.addEventListener('interaction-notice-resolved', onResolved)

    return () => {
      offFallback()
      offClicked()
      window.removeEventListener('interaction-notice-resolved', onResolved)
    }
  }, [navigate])

  if (items.length === 0) return null

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-h-[70vh] w-72 flex-col-reverse gap-2.5 overflow-y-auto pr-1">
      {items.map((item) => (
        <div
          key={item.id}
          role="button"
          tabIndex={0}
          onClick={() => {
            setItems((prev) => prev.filter((i) => i.id !== item.id))
            const url = notificationTarget(item)
            if (url) navigate(url)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              setItems((prev) => prev.filter((i) => i.id !== item.id))
              const url = notificationTarget(item)
              if (url) navigate(url)
            }
          }}
          className="pointer-events-auto block cursor-pointer text-left"
        >
          <FallbackCard
            item={item}
            onClose={(e) => {
              e.stopPropagation()
              setItems((prev) => prev.filter((i) => i.id !== item.id))
            }}
          />
        </div>
      ))}
    </div>
  )
}
