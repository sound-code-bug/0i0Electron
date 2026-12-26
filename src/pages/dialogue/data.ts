import type { ToolRecord } from "./types";
import type { DialogueVideo, WebSearchSummary } from "@/services/api/client-chat";

export interface DialogueCharacter {
  id: string;
  name: string;
  avatar: string;
  color: string;
  tagline: string;
  /** 角色简介（服务端 agents.description）。侧栏角色卡片展示用。 */
  description?: string;
  status: string;
  emotion: string;
  avatarUrl?: string;
}

export const characters: Record<string, DialogueCharacter> = {};

export type DialogueCharacterId = string;
export type DialogueConversationType = "roleplay" | "group" | "story";

export interface DialogueChoice {
  id: string;
  text: string;
}

export interface DialogueScene {
  chapter: string;
  mood: "calm" | "tense" | "warm";
  progress: number;
  members: DialogueCharacterId[];
  choices: DialogueChoice[];
}

interface DialogueConversationBase {
  id: string;
  /** 当前会话主 Agent ID。 */
  agentId?: number;
  /** 服务端当前使用的文本模型，例如 qwen3.6-plus / deepseek-chat */
  textModel?: string;
  /**
   * 角色名称 / 会话标题。
   *
   * 这两个字段只有部分会话类型有：角色扮演有 agentName 无 title，
   * 群聊与剧情有 title。放在基类里声明为可选，读取处才能安全地
   * 对联合类型统一取 `active?.agentName` / `active?.title`。
   */
  agentName?: string;
  title?: string;
  last: string;
  time: string;
  unread: number;
  messages: DialogueMessage[];
  /** 该角色是否开启虚拟生命（同一角色的会话共享） */
  virtualLifeEnabled?: boolean;
  /** 是否开启心跳主动消息（会话级） */
  proactiveEnabled?: boolean;
}

export interface RoleplayConversation extends DialogueConversationBase {
  type: "roleplay";
  charId: DialogueCharacterId;
  agentName?: string;
  agentAvatar?: string;
  /** 生效头像（用户专属覆盖优先，其次服务器默认） */
  agentAvatarUrl?: string;
  /** 用户专属头像覆盖路径（没有则为空） */
  agentAvatarOverride?: string;
  /** 服务器默认头像路径（永不被专属覆盖改写） */
  agentAvatarDefault?: string;
  agentColor?: string;
  agentTagline?: string;
}

export interface GroupConversation extends DialogueConversationBase {
  type: "group";
  title: string;
  subtitle: string;
  avatar: string;
  color: string;
  members: DialogueCharacterId[];
  /** 群成员展示资料（姓名 / 头像），会话列表拼群头像用 */
  memberProfiles?: DialogueGroupMember[];
}

export interface DialogueGroupMember {
  id: DialogueCharacterId;
  name: string;
  icon: string;
}

export interface StoryConversation extends DialogueConversationBase {
  type: "story";
  title: string;
  subtitle: string;
  avatar: string;
  color: string;
  scene: DialogueScene;
}

export type DialogueConversation =
  | RoleplayConversation
  | GroupConversation
  | StoryConversation;

export interface NarrationMessage {
  id: number;
  /**
   * 渲染与去重用的稳定标识。
   *
   * `id` 要保留数值语义（后端消息 ID、流式轮次的区间过滤），不能换成字符串；
   * 但一条剧情消息会被拆成旁白 + 多条对白，只靠数值 id 容易与普通消息撞号。
   * 拆分出来的子消息在这里给出唯一 key，渲染和去重一律优先用它。
   */
  key?: string;
  role: "narration";
  text: string;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
  /** 正在接收流式数据；流式与最终结果共用 Markdown 渲染，仅对解析频率节流 */
  streaming?: boolean;
  /**
   * 系统提示行（目前只有「换模型」）。
   *
   * 借用旁白这个 role：它本来就不套气泡、不带头像，渲染层再按这个标记
   * 换成一条居中分隔（样式同时间分隔条）。不单开 role 是为了不打乱
   * Message.tsx 里那些按「非 user / 非旁白 = AI 消息」收窄的类型判断。
   */
  notice?: boolean;
  /** 提示行的语气：error 用于「切换后首轮失败」 */
  noticeTone?: "info" | "error";
}

export interface UserMessageAttachment {
  name: string;
  /** 图片预览地址 */
  url?: string;
  isImage?: boolean;
}

export interface UserMessage {
  id: number;
  /** 见 NarrationMessage.key */
  key?: string;
  role: "user";
  text: string;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  /** 用户发送的附件（图片或文件） */
  attachments?: UserMessageAttachment[];
  /** 这一轮请求失败了（没有拿到回复），用于显示「未送达 · 重试」 */
  failed?: boolean;
  /** 另一位角色来串门时，留言者的名字与头像 */
  visitFrom?: {
    label: string;
    avatarUrl?: string;
  };
}

export interface AiMessage {
  id: number;
  voiceReply?: boolean;
  /** 见 NarrationMessage.key */
  key?: string;
  role: "ai";  charId: DialogueCharacterId;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  speakerName?: string;
  speakerAvatarUrl?: string;
  lines: string[];
  reasoning?: string;
  tools?: ToolRecord[];
  /**
   * 服务端这一轮还在等客户端回传工具结果（metadata.pending_tool_calls）。
   * 页面刷新打断执行时，靠它判断「继续执行」是不是还有意义。
   */
  pendingToolCalls?: boolean;
  /** 本轮联网检索来源摘要 */
  webSearch?: WebSearchSummary;
  /** 工具或接口生成的图片地址 */
  imageUrl?: string;
  /** 工具生成的视频（持久化在消息 metadata.video） */
  video?: DialogueVideo;
  /** 正在接收流式数据；流式与最终结果共用 Markdown 渲染，仅对解析频率节流 */
  streaming?: boolean;
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
  /** 本轮消耗的积分（后端按 token 计费后回填） */
  pointsConsumed?: number;
  /** 生成中的实时估算积分（按输入成本 + 已输出字数累加，done 后由 pointsConsumed 接管） */
  livePoints?: number;
  /** 本轮真实耗时（毫秒）：取后端 done.timing.total_ms，工具轮累加，与日志同口径 */
  elapsedMs?: number;
  /**
   * 本回合点发送的时刻。
   *
   * 一个用户回合会被拆成多条消息（每轮工具一次），若计时从「这条消息的
   * timestamp」起算，工具执行期间没有任何一条消息在流式输出，秒数就会
   * 定格在某个值上一动不动。带上回合起点后，续轮消息也能接着同一根秒表走。
   */
  turnStartedAt?: number;
  /**
   * 本条是同一次回复的后续段落（同回合前一屏已经画过头像与名字）。
   * 执行记录拆成多段后，续段不再重复头像和称呼，避免一屏出现四五个角色名。
   */
  continuedFromPrevious?: boolean;
  /** 扣费后的剩余积分 */
  remainingPoints?: number;
  /** 本条回复所属的 Agent */
  agentId?: number;
  /** 语音通话结束记录，在正文前显示线性电话图标 */
  voiceCall?: boolean;
  /** 模型在 finish_turn / 语音工具里决定的表情（emoji 或简短表情词），消息旁渲染 */
  expression?: string;
}

export type DialogueMessage = NarrationMessage | UserMessage | AiMessage;
export interface DialogueIdentity {
  name: string;
  avatar: string;
  desc: string;
}

export const initialConversations: DialogueConversation[] = [];
