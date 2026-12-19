import type {
  ToolResultPayload,
  WebSearchSummary,
} from '@/services/api/client-chat'

/**
 * 对话页共享类型定义。
 *
 * 页面 / hooks / 组件之间通过本文件统一定义数据结构，
 * 避免在业务代码中重复声明、出现不一致。
 */

/** 工具调用记录（Function Calling） */
export interface ToolRecord {
  id: string
  name: string
  args: string
  /** 展示给用户的中文说明（如「联网搜索：xxx」），由 agent-tools.describeToolCall 生成 */
  label?: string
  status: 'running' | 'done' | 'error'
  result?: string
  startedAt?: number
  durationMs?: number
  speakerAgentId?: number
}

/** 生成过程的单个阶段（准备 / 思考 / 组织回复 / 工具 / 检查内容） */
export type ProcessStageStatus = 'pending' | 'active' | 'done' | 'error'

export interface ProcessStage {
  key: string
  label: string
  /** 次要说明，如记忆条数、工具目标 */
  detail?: string
  status: ProcessStageStatus
  /** 阶段耗时（毫秒）；后端准备阶段带真实耗时 */
  durationMs?: number
  /** 前端记录的开始时间，进行中的阶段据此显示实时秒数 */
  startedAt?: number
  /** 群聊接话时标记阶段属于哪位发言人 */
  speakerAgentId?: number
}

/** 回复版本（重新生成时保留的历史版本） */
export interface MessageVersion {
  id: string
  content: string
  reasoning?: string
  totalTokens?: number
  createdAt?: number
}

/** 本地消息视图（从后端 ChatMessage / SSE 事件映射） */
export interface MessageView {
  id: string
  role: 'user' | 'assistant' | 'narration'
  content: string
  /** 剧情对白的说话人 */
  speakerName?: string
  time: string
  /** 原始时间戳（毫秒），用于微信式时间分隔（相邻消息间隔判断） */
  timestamp?: number
  /** 思考过程（reasoning_content） */
  reasoning?: string
  /** 本轮工具调用记录（Function Calling） */
  tools?: ToolRecord[]
  /** 本轮联网检索来源摘要 */
  webSearch?: WebSearchSummary
  /** 是否正在流式输出 */
  streaming?: boolean
  /** 实时生成消息标记：后端一次性返回时由前端按字符补帧显示（历史消息不触发） */
  typewriter?: boolean
  /** 模型回复序号；角色引号气泡由前端按段落拆分 */
  messageIndex?: number
  /** 重新生成的历史版本（versions[0] 为最早版本） */
  versions?: MessageVersion[]
  /** 当前显示的版本索引（默认指向最后一个版本） */
  currentVersionIndex?: number
  /** 本轮 token 消耗 */
  totalTokens?: number
  /** 本轮消耗积分（done 事件 points_consumed，真实扣费） */
  pointsConsumed?: number
  /** 生成中的实时估算积分（由 chunk 累加，done 后由 pointsConsumed 接管） */
  livePoints?: number
  /** 扣费后剩余积分（done 事件 remaining_points） */
  remainingPoints?: number
  /** 本回合点发送的时刻；同一回合的多轮消息共用同一根秒表 */
  turnStartedAt?: number
  /** 同一次回复的后续段落：不重复头像与称呼 */
  continuedFromPrevious?: boolean
  /** 生成图片的地址（done 事件 image_url / 历史消息 image_url） */
  imageUrl?: string
  /** 是否可重试（发送失败时标记） */
  retryable?: boolean
  /** 是否为自动存储了记忆的消息 */
  hasMemory?: boolean
  /** 本条回复所属的 Agent */
  agentId?: number
}

/** 对话功能开关集合（对应后端 chat 请求参数） */
export type ThinkingMode = 'auto' | 'enabled' | 'disabled'

export interface ChatOptions {
  /** 流式对话 → stream */
  streamMode: boolean
  /** 分段回复 → split_reply */
  segmentedMode: boolean
  /** 自动滚动（仅前端行为，不对应后端参数） */
  autoScroll: boolean
  /** 技能自动匹配 → skill_auto_match（关闭后只使用手动选中的技能） */
  skillAutoMatch: boolean
  /** 思考模式：auto=后端自动判断；enabled/disabled=强制开启/关闭 */
  thinkingMode: ThinkingMode
}

/** 功能标签开关定义 */
export interface FunctionChip {
  key: string
  label: string
  active: boolean
  onClick: () => void
}

/** 本地工具调用（tool_call 事件或非流式 tool_calls 字段） */
export interface ToolCallInput {
  tool_call_id: string
  name: string
  arguments: string
}

export type { ToolResultPayload }
