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
import SettingSelect from './SettingSelect'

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
      icon={<MessagesSquare className="size-[18px]" />}
      label="微信使用会话"
      desc="选择 ClawBot 继续使用哪个已有会话；自动新建会在首条微信消息时创建"
    >
      <div className="flex items-center gap-2">
        {loading && (
          <Loader2 className="size-3 animate-spin text-(--color-text-secondary)" />
        )}
        <SettingSelect
          value={selected}
          disabled={loading}
          onChange={handleChange}
          className="max-w-56"
          options={[
            { value: '', label: '自动新建会话' },
            ...(missingSelected
              ? [{ value: selected, label: '当前会话（可能已删除）' }]
              : []),
            ...conversations.map((conversation) => ({
              value: conversation.uuid,
              label:
                conversation.title ||
                conversation.agent_name ||
                conversation.uuid.slice(0, 8),
              hint: conversation.last_message_content?.slice(0, 28),
            })),
          ]}
        />
      </div>
    </SettingRow>
  )
}
