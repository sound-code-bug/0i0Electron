import type { ReactNode } from 'react'
import type { ChatOptions } from '@/pages/dialogue/types'

/**
 * 通用对话面板（可跨页面复用）的属性定义。
 *
 * 只需传入唯一会话 uuid，即可自动拉取该会话的历史对话、初始化流式对话流程。
 */
export interface ChatPanelProps {
  /** 唯一会话 uuid（与后端会话绑定） */
  uuid: string
  /** 群聊模式：true 时按群聊渲染（uuid 为群聊 uuid），其余参数（title/className/toolbar 等）同样可用 */
  groupMode?: boolean
  /** 面板标题（默认显示「AI 对话」） */
  title?: string
  /** 容器高度（Tailwind 高度类，默认 h-full） */
  className?: string
  /** 初始功能开关配置（覆盖默认值） */
  initialOptions?: Partial<ChatOptions>
  /** 助手头像文字（默认标题首字符） */
  avatarText?: string
  /** 助手头像图片地址（优先于 avatarText 显示） */
  agentAvatar?: string
  /** 当前会话的角色 ID */
  agentId?: number
  /** 头部工具栏插槽：替换默认的标题显示 */
  toolbar?: ReactNode
  /** 会话列表刷新回调（完成回复 / 主动消息 / 清未读后调用） */
  onConversationsChanged?: () => void
  /** 当前会话被标记为已读时的本地回调（传入 uuid，用于乐观更新未读数） */
  onConversationRead?: (uuid: string) => void
  /** 当前会话的角色名称（用于智能体记忆 SOUL.md） */
  agentName?: string
  /** 初始消息：挂载后自动发送（用于首页跳转新建对话场景） */
  initialMessage?: string
  /** 对话回合完成回调（用户消息 + AI 回复），用于统计/记忆同步 */
  onTurnComplete?: (userMessage: string, aiResponse: string) => void
  /** 后端创建会话后回调（返回真实 conversation_id），用于更新浏览器 URL */
  onConversationCreated?: (backendUuid: string) => void
  /** 群聊模式下删除群聊成功后回调（用于列表刷新） */
  onGroupDeleted?: () => void
}

/** ChatPanel 默认功能开关配置 */
export const DEFAULT_OPTIONS: ChatOptions = {
  streamMode: true,
  segmentedMode: false,
  autoScroll: true,
  // 默认开启技能自动匹配：未手动选技能时，后端按消息内容自动注入已启用技能
  skillAutoMatch: true,
  // 思考模式默认自动：后端按消息复杂度决定是否展示 reasoning
  thinkingMode: 'auto',
}
