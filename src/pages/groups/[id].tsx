import { Navigate, useParams } from 'react-router-dom'

/** 群聊详情与角色对话统一放在会话中心页面。 */
export default function GroupChatPage() {
  const { id = '' } = useParams<{ id: string }>()

  return (
    <Navigate
      replace
      to={`/dialogue?uuid=${encodeURIComponent(id)}`}
    />
  )
}
