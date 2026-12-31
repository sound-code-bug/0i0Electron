import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getConversations,
  deleteConversation,
  type Conversation,
} from '@/services/api/client-chat'

/**
 * 会话列表与消息历史管理 Hook。
 *
 * 职责：
 * - 加载 / 刷新会话列表，维护当前选中会话
 * - 加载指定会话的消息历史（映射为 MessageView）
 * - 删除会话 / 新建会话（清空选中与历史）
 */
export function useConversations(loggedIn: boolean) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState('')
  const [loadingConvs, setLoadingConvs] = useState(true)
  /** 是否已完成首次加载（后续刷新静默，避免列表闪现"加载中"） */
  const loadedRef = useRef(false)
  /** 搜索关键词（防抖 300ms 后刷新列表，keywordRef 供其他刷新入口复用当前关键词） */
  const [keyword, setKeyword] = useState('')
  const keywordRef = useRef('')
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  /**
   * 加载对话列表；列表非空且未选中时默认选第一条。
   * 返回拉取到的列表，供 selectConversation 等异步回调直接判断，避免闭包过期。
   */
  const loadConversations = useCallback(async (): Promise<Conversation[]> => {
    // 登录守卫兜底：未登录不发请求（事件监听/搜索防抖等入口都走这里），
    // 并清掉残留列表与选中，避免登出后还挂着上一账号的会话。
    if (!loggedIn) {
      setConversations([])
      setActiveId('')
      setLoadingConvs(false)
      loadedRef.current = false
      return []
    }
    try {
      // 仅首次加载显示 loading；已有数据的刷新静默更新
      if (!loadedRef.current) setLoadingConvs(true)
      const res = await getConversations(1, 20, keywordRef.current)
      // 接口异常时 data 可能为空，不能让列表渲染崩掉
      const items = res.data?.data ?? []
      loadedRef.current = true
      setConversations(items)
      setActiveId((prev) => (items.length > 0 && !prev ? items[0].uuid : prev))
      return items
    } catch {
      // 未登录或网络错误时不阻塞渲染
      return []
    } finally {
      setLoadingConvs(false)
    }
  }, [loggedIn])

  useEffect(() => {
    if (loggedIn) {
      void loadConversations()
    } else {
      // 登出清会话状态
      setConversations([])
      setActiveId('')
      setKeyword('')
      keywordRef.current = ''
      loadedRef.current = false
      setLoadingConvs(false)
    }
  }, [loggedIn, loadConversations])

  /** 搜索关键词变更：本地立即更新，防抖后重新请求 */
  const handleKeywordChange = useCallback(
    (value: string) => {
      setKeyword(value)
      keywordRef.current = value
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      searchTimerRef.current = setTimeout(() => {
        void loadConversations()
      }, 300)
    },
    [loadConversations],
  )

  // 卸载时清理防抖定时器
  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    }
  }, [])

  // 主动消息到达时刷新会话列表（未读数更新）
  useEffect(() => {
    const handleProactive = () => void loadConversations()
    window.addEventListener('proactive-message', handleProactive)
    return () => window.removeEventListener('proactive-message', handleProactive)
  }, [loadConversations])

  // 微信消息到达时刷新会话列表（微信对话同步到 App 对话历史）
  useEffect(() => {
    const handleWechat = () => void loadConversations()
    window.addEventListener('wechat-message', handleWechat)
    return () => window.removeEventListener('wechat-message', handleWechat)
  }, [loadConversations])

  // 全部对话被清除时，立即清空列表并重新加载（确认空列表）
  useEffect(() => {
    const handleCleared = () => {
      setConversations([])
      setActiveId('')
      void loadConversations()
    }
    window.addEventListener('conversations-cleared', handleCleared)
    return () => window.removeEventListener('conversations-cleared', handleCleared)
  }, [loadConversations])

  /** 删除会话；若删除的是当前选中会话则清空选中 */
  const removeConversation = useCallback(
    async (uuid: string): Promise<void> => {
      if (!loggedIn) return
      try {
        await deleteConversation(uuid)
        setActiveId((prev) => {
          if (prev === uuid) return ''
          return prev
        })
        void loadConversations()
      } catch {
        // 删除失败静默处理
      }
    },
    [loadConversations, loggedIn],
  )

  /** 新建会话：清空选中与历史 */
  const reset = useCallback(() => {
    setActiveId('')
  }, [])

  /**
   * 乐观清零指定会话的未读数：本地立即更新，不等待后端确认。
   * 用于"打开会话即已读"的微信式体验，避免 ack-batch 异步延迟或后端异常导致红点残留。
   */
  const optimisticallyClearUnread = useCallback((uuid: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.uuid === uuid ? { ...c, unread_count: 0 } : c)),
    )
  }, [])

  /**
   * 选中指定会话：始终刷新一次列表，再根据最新列表选中对应会话。
   * 用于微信消息到达等"会话可能刚被后端创建、前端列表尚未刷新"的异步场景，
   * 避免事件到来时因列表未包含该 uuid 而无法切换到对应会话，同时更新会话预览/未读数。
   */
  const selectConversation = useCallback(
    async (uuid: string): Promise<boolean> => {
      if (!uuid) return false
      // 始终刷新一次：既保证"后端刚新建会话"时能拿到最新列表，也顺带更新
      // 会话预览 / 未读数。
      const items = await loadConversations()
      if (items.some((c) => c.uuid === uuid)) {
        setActiveId(uuid)
        return true
      }
      return false
    },
    [loadConversations],
  )

  return {
    conversations,
    activeId,
    setActiveId,
    loadingConvs,
    keyword,
    handleKeywordChange,
    loadConversations,
    selectConversation,
    removeConversation,
    reset,
    optimisticallyClearUnread,
  }
}
