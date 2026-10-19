import { useEffect, useState } from 'react'
import { Loader2, MessagesSquare } from 'lucide-react'

import {
  getConversations,
  type Conversation,
} from '@/services/api/client-chat'
import {
  getWechatPreferredConversationUuid,
  setWechatConversationTarget,
} from '@/services/wechat-sync'
import SettingRow from './SettingRow'

export default function WechatConversationPicker({
  notify,
}: {
  notify: (message: string, type?: 'success' | 'error') => void
}) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [selected, setSelected] = useState(() =>
    getWechatPreferredConversationUuid(),
  )
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    getConversations(1, 200)
      .then((res) => {
        if (!cancelled) setConversations(res.data?.data ?? [])
      })
      .catch(() => {
        if (!cancelled) setConversations([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleChange = (value: string) => {
    const next = value.trim()
    setSelected(next)
    setWechatConversationTarget(next || null)
    notify(
      next
        ? '微信 ClawBot 已切换到你选择的会话'
        : '微信 ClawBot 将在下一条消息时自动新建会话',
    )
  }

  const missingSelected =
    Boolean(selected) &&
    !conversations.some((conversation) => conversation.uuid === selected)

  return (
    <SettingRow
      icon={<MessagesSquare className="size-4" />}
      label="微信使用会话"
      desc="选择 ClawBot 继续使用哪个已有会话；自动新建会在首条微信消息时创建"
    >
      <div className="flex items-center gap-2">
        {loading && (
          <Loader2 className="size-3 animate-spin text-(--color-text-secondary)" />
        )}
        <select
          value={selected}
          onChange={(event) => handleChange(event.target.value)}
          disabled={loading}
          className="max-w-56 cursor-pointer rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-2.5 py-1.5 text-xs text-(--color-text-primary) outline-none transition-colors focus:border-(--color-accent) disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">自动新建会话</option>
          {missingSelected && (
            <option value={selected}>当前会话（可能已删除）</option>
          )}
          {conversations.map((conversation) => (
            <option key={conversation.uuid} value={conversation.uuid}>
              {conversation.title ||
                conversation.agent_name ||
                conversation.uuid.slice(0, 8)}
              {conversation.last_message_content
                ? ` · ${conversation.last_message_content.slice(0, 18)}`
                : ''}
            </option>
          ))}
        </select>
      </div>
    </SettingRow>
  )
}
