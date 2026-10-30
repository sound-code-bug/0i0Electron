/**
 * 后端 API 客户端统一导出。
 *
 * 模块划分（按后端 routes.php 接口组）：
 * - client-auth       注册 / 登录（公开）
 * - client-characters 角色 / 技能列表（需 token）
 * - client-user    用户信息 / 设置（需 token）
 * - client-chat    流式对话 / 会话管理（需 token）
 * - client-points  积分 / 充值（需 token）
 * - client-proactive 主动消息（需 token）
 * - client-scheduled-tasks 定时 Agent 任务（需 token）
 * - client-agent-learning Agent 私有学习记录（需 token）
 */


export {
  register,
  login,
  getCaptcha,
  type RegisterRequest,
  type LoginRequest,
  type AuthUser,
  type AuthResult,
  type CaptchaResult,
} from './api/client-auth'

export {
  getUserInfo,
  updateProfile,
  changePassword,
  type ProfileUpdateRequest,
  type ChangePasswordRequest,
} from './api/client-user'

export {
  getConversations,
  getConversationMessages,
  deleteConversation,
  deleteAllConversations,
  streamRegenerate,
  streamEditMessage,
  streamChat,
  parseSSEStream,
  type ChatMessage,
  type Conversation,
  type ChatRequest,
  type EditMessageRequest,
  type ConversationListResponse,
  type ConversationMessagesResponse,
} from './api/client-chat'

export {
  getUserPoints,
  getRechargeOptions,
  createRecharge,
  getRechargeRecords,
  deductPoints,
  getDeductionRecords,
  type PointsOverview,
  type RechargeOptionsPayload,
  type RechargeRecordItem,
  type DeductionRecordItem,
} from './api/client-points'

export {
  getProactiveStatus,
  toggleMaster,
  toggleCurrent,
  pollProactive,
  ackProactive,
  ackBatchProactive,
  getUnreadSummary,
  type ProactivePollMessage,
  type ProactivePollResult,
  type ProactiveStatus,
  type UnreadSummary,
} from './api/client-proactive'

export {
  listScheduledTasks,
  createScheduledTask,
  resolveScheduledTask,
  deleteScheduledTask,
  runScheduledTaskNow,
  type ScheduledTask,
  type ScheduledTaskStatus,
  type ScheduledTaskType,
  type ScheduledTaskScheduleInput,
  type CreateScheduledTaskInput,
} from './api/client-scheduled-tasks'

export {
  saveAgentLearning,
  listAgentLearning,
  deleteAgentLearning,
  type AgentLearningSource,
  type AgentLearningRecord,
  type SaveAgentLearningInput,
} from './api/client-agent-learning'

export {
  getClientToken,
  setClientToken,
  clearClientToken,
  getClientRefreshToken,
  setClientRefreshToken,
  clearClientRefreshToken,
  clientFetch,
  type ApiResult,
  type PaginatedData,
  type ListData,
} from './api/index'

export {
  getMemories,
  createMemory,
  updateMemory,
  deleteMemory,
  clearAllMemories,
  exportSettingsAndMemory,
  type ClientApiResult,
  type MemoryItem,
  type MemoryListResponse,
  type SettingsExportData,
} from './api/client-settings'

export {
  uploadClientImage,
  type UploadImageResponse,
} from './api/client-upload'
