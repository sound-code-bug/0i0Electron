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
  last: string;
  time: string;
  unread: number;
  messages: DialogueMessage[];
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
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
  /** 正在接收流式数据；此时旁白按纯文本渲染，结束后再按 Markdown 渲染 */
  streaming?: boolean;
}

export interface UserMessage {
  id: number;
  role: "user";
  text: string;
}

export interface AiMessage {
  id: number;
  role: "ai";
  charId: DialogueCharacterId;
  speakerName?: string;
  speakerAvatarUrl?: string;
  lines: string[];
  reasoning?: string;
  tools?: ToolRecord[];
  /** 工具或接口生成的图片地址 */
  imageUrl?: string;
  /** 正在接收流式数据；此时正文按纯文本渲染，结束后再按 Markdown 渲染 */
  streaming?: boolean;
  /** 本轮实际使用的长期记忆条数 */
  memoryUsed?: number;
}

export type DialogueMessage = NarrationMessage | UserMessage | AiMessage;

export interface DialogueIdentity {
  name: string;
  avatar: string;
  desc: string;
}

export const initialConversations: DialogueConversation[] = [];
