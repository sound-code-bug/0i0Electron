import { useCallback, useEffect, useRef, useState } from 'react'
import type { MessageView } from '@/pages/dialogue/types'
import {
  getProactiveStatus,
  toggleMaster,
  toggleCurrent,
  ackBatchProactive,
} from '@/services/api/client-proactive'

/**
 * 主动消息：开关状态管理 + 全局事件接收。
 *
 * 接收路径（仅一条）：
 * - 全局 ProactivePollPump → CustomEvent("proactive-message") — 由 useConversations 刷新列表，
 *   此处仅负责追加消息到当前对话。
 *
 * 去重：receivedIdsRef 记录已展示的 proactive message id。
 *
 * 注意：不再启动独立轮询定时器，避免与全局 ProactivePollPump 形成双份 30 秒定时器。
 */
interface UseProactiveMessagesOptions {
  /** 当前会话 uuid（无则不启用） */
  activeUuid?: string
  /** 标记已读成功后回调（用于刷新会话列表） */
  onAcked?: () => void
  /** 当前会话被标记为已读时的本地回调（传入 uuid，用于乐观更新未读数） */
  onConversationRead?: (uuid: string) => void
  setMessages: React.Dispatch<React.SetStateAction<MessageView[]>>
}

export function useProactiveMessages({
  activeUuid,
  setMessages,
  onAcked,
  onConversationRead,
}: UseProactiveMessagesOptions) {
  const [proactiveEnabled, setProactiveEnabled] = useState(false)
  const [proactiveMasterEnabled, setProactiveMasterEnabled] = useState(false)
  const [proactiveLoading, setProactiveLoading] = useState(false)

  // 当 activeUuid 变化时，拉取主动消息状态
  useEffect(() => {
    if (!activeUuid) {
      setProactiveEnabled(false)
      setProactiveMasterEnabled(false)
      return
    }
    setProactiveLoading(true)
    getProactiveStatus(activeUuid)
      .then((res) => {
        if (res.status !== 200) return
        setProactiveEnabled(!!res.data?.current_enabled)
        setProactiveMasterEnabled(!!res.data?.proactive_enabled)
      })
      .catch(() => {})
      .finally(() => setProactiveLoading(false))
  }, [activeUuid])

  const handleToggleProactive = useCallback(
    async (newEnabled: boolean) => {
      if (!activeUuid || proactiveLoading) return
      setProactiveLoading(true)
      setProactiveEnabled(newEnabled)
      try {
        if (newEnabled && !proactiveMasterEnabled) {
          await toggleMaster(true)
        }
        await toggleCurrent(activeUuid, newEnabled)
      } catch (e) {
        console.error('切换主动消息失败', e)
        setProactiveEnabled(!newEnabled)
      } finally {
        try {
          const statusRes = await getProactiveStatus(activeUuid)
          if (statusRes.status === 200) {
            setProactiveEnabled(!!statusRes.data?.current_enabled)
            setProactiveMasterEnabled(!!statusRes.data?.proactive_enabled)
          }
        } catch {
          /* 静默 */
        }
        setProactiveLoading(false)
      }
    },
    [activeUuid, proactiveLoading, proactiveMasterEnabled],
  )

  // ── 全局事件接收 ──
  const receivedIdsRef = useRef(new Set<string>())

  /** 收到主动消息时追加到当前对话列表（去重） */
  const appendProactiveMessage = useCallback(
    (msgId: string, content: string) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msgId)) return prev
        return [
          ...prev,
          { id: msgId, role: 'assistant', content, time: '', timestamp: Date.now() },
        ]
      })
      // 注：不再调用 onRefreshList —— useConversations 已监听 proactive-message 事件刷新列表，
      // 此处再调会导致同一次事件触发两次 getConversations() 请求。
    },
    [setMessages],
  )

  // 接收全局 ProactivePollPump 广播的消息
  useEffect(() => {
    if (!proactiveEnabled || !activeUuid) return

    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { content?: string; id?: number | string; conversationUuid?: string }
        | undefined
      if (!detail?.content || !detail?.id) return
      if (detail.conversationUuid && detail.conversationUuid !== activeUuid) return

      const msgId = String(detail.id)
      if (receivedIdsRef.current.has(msgId)) return
      receivedIdsRef.current.add(msgId)

      appendProactiveMessage(msgId, detail.content)
      // 用户正在查看该会话：消息已实时展示，立即标记已读，避免未读徽标残留
      onConversationRead?.(activeUuid)
      void ackBatchProactive(activeUuid)
        .then((res) => {
          if (res.status === 200) {
            onAcked?.()
          } else {
            console.warn('[useProactiveMessages] ackBatchProactive non-200:', res)
          }
        })
        .catch((err) => {
          console.warn('[useProactiveMessages] ackBatchProactive failed:', err)
        })
    }

    window.addEventListener('proactive-message', handler)
    return () => window.removeEventListener('proactive-message', handler)
  }, [activeUuid, proactiveEnabled, appendProactiveMessage, onAcked, onConversationRead])

  return {
    proactiveEnabled,
    proactiveLoading,
    handleToggleProactive,
  }
}
