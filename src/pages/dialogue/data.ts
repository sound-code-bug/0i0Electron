import type { ToolRecord } from "./types";

export interface DialogueCharacter {
  id: string;
  name: string;
  avatar: string;
  color: string;
  tagline: string;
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
  last: string;
  time: string;
  unread: number;
  messages: DialogueMessage[];
  /** 该会话是否开启虚拟生命（每个会话独立） */
  virtualLifeEnabled?: boolean;
}

export interface RoleplayConversation extends DialogueConversationBase {
  type: "roleplay";
  charId: DialogueCharacterId;
  agentName?: string;
  agentAvatar?: string;
  agentAvatarUrl?: string;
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
  role: "narration";
  text: string;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
  /** 正在接收流式数据；流式与最终结果共用 Markdown 渲染，仅对解析频率节流 */
  streaming?: boolean;
}

export interface UserMessageAttachment {
  name: string;
  /** 图片预览地址 */
  url?: string;
  isImage?: boolean;
}

export interface UserMessage {
  id: number;
  role: "user";
  text: string;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  /** 用户发送的附件（图片或文件） */
  attachments?: UserMessageAttachment[];
}

export interface AiMessage {
  id: number;
  role: "ai";
  charId: DialogueCharacterId;
  /** 原始时间戳（毫秒），用于消息时间分隔 */
  timestamp?: number;
  speakerName?: string;
  speakerAvatarUrl?: string;
  lines: string[];
  reasoning?: string;
  tools?: ToolRecord[];
  /** 工具或接口生成的图片地址 */
  imageUrl?: string;
  /** 正在接收流式数据；流式与最终结果共用 Markdown 渲染，仅对解析频率节流 */
  streaming?: boolean;
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
  /** 本轮消耗的积分（后端按 token 计费后回填） */
  pointsConsumed?: number;
  /** 扣费后的剩余积分 */
  remainingPoints?: number;
  /** 本条回复所属的 Agent */
  agentId?: number;
}

export type DialogueMessage = NarrationMessage | UserMessage | AiMessage;

export interface DialogueIdentity {
  name: string;
  avatar: string;
  desc: string;
}

export const initialConversations: DialogueConversation[] = [];
