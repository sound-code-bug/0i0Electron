import { useEffect, useState } from 'react'
import { getWechatConversationUuids } from '@/services/wechat-sync'

/**
 * 返回"通过微信 ClawBot 创建/绑定"的会话 uuid 集合。
 *
 * 基于 wechat-conversation-map（微信用户 id -> 会话 uuid）派生，并监听
 * wechat-message / wechat-received / storage 事件实时刷新，供会话列表打"微信"标识。
 */
export function useWechatConversationUuids(): Set<string> {
  const [uuids, setUuids] = useState<Set<string>>(() => getWechatConversationUuids())

  useEffect(() => {
    const refresh = () => setUuids(getWechatConversationUuids())
    window.addEventListener('wechat-message', refresh)
    window.addEventListener('wechat-received', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('wechat-message', refresh)
      window.removeEventListener('wechat-received', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  return uuids
}
