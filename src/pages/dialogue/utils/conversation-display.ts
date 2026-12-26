import {
  characters,
  type DialogueConversation,
} from "../data";

export interface ConversationDisplay {
  title: string;
  avatar: string;
  avatarUrl?: string;
  color: string;
  isGroup: boolean;
}

/**
 * 会话在列表、头像坞与顶栏中的统一展示信息。
 *
 * 服务端返回的角色会话可能只有名称没有头像，这时逐级回退到
 * 角色表、名称首字，保证任何入口都不会出现空白头像。
 */
export function getConversationDisplay(
  conversation: DialogueConversation,
): ConversationDisplay {
  if (conversation.type === "roleplay") {
    const character = characters[conversation.charId];
    const title = conversation.agentName || character?.name || "角色";
    return {
      title,
      avatar:
        conversation.agentAvatar ||
        character?.avatar ||
        Array.from(title)[0] ||
        "角",
      avatarUrl: conversation.agentAvatarUrl,
      color: conversation.agentColor || character?.color || "#8B7CF6",
      isGroup: false,
    };
  }

  const rawAvatar = conversation.avatar?.trim() || "";
  const avatarUrl =
    /^(https?:|data:|file:|\/)/i.test(rawAvatar) ||
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(rawAvatar)
      ? rawAvatar
      : undefined;
  return {
    title: conversation.title,
    avatar: avatarUrl
      ? Array.from(conversation.title)[0] ||
        (conversation.type === "group" ? "群" : "剧")
      : rawAvatar || (conversation.type === "group" ? "群" : "剧"),
    avatarUrl,
    color: conversation.color || "#64748B",
    isGroup: conversation.type === "group",
  };
}

/** 会话预览文案：空会话给一句可读的占位，而不是一条空白行 */
export function getConversationPreview(
  conversation: DialogueConversation,
): string {
  const text = conversation.last.trim();
  if (text) return text;
  return conversation.type === "story"
    ? "故事还没有开始…"
    : conversation.type === "group"
      ? "群聊里还没有新消息"
      : "打个招呼，开始对话吧";
}
