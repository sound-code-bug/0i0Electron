import { ArrowLeft, Users } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import GroupChatPanel from '@/components/groups/GroupChatPanel'
import { AppPageShell } from '@/layout'

/** 群聊独立页（主要使用入口在“对话管理”页内嵌，此页保留供直达链接） */
export default function GroupChatPage() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  return (
    <AppPageShell
      title="群聊详情"
      description="成员协作与剧情推进会在同一个上下文中进行"
      icon={Users}
      scroll={false}
      actions={
        <button
          type="button"
          onClick={() => navigate('/groups')}
          className="workspace-button"
        >
          <ArrowLeft />
          返回群聊
        </button>
      }
    >
      <GroupChatPanel
        uuid={id}
        showHeader={false}
        onDeleted={() => navigate('/groups')}
      />
    </AppPageShell>
  )
}
