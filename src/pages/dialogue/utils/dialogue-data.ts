import type {
  ChatMessage,
  Conversation,
  ToolResultPayload,
} from "@/services/api/client-chat";
import type { UserInfo } from "@/services/api/client-user";
import { describeToolCall } from "@/services/agent-tools";
import { IMAGE_TOOL_NAMES } from "@/services/image-tools";
import { attachUrl } from "@/utils/attach";
import type {
  DialogueChoice,
  DialogueCharacter,
  DialogueCharacterId,
  DialogueConversation,
  DialogueIdentity,
  DialogueMessage,
  NarrationMessage,
} from "../data";

export const DEFAULT_IDENTITY: DialogueIdentity = {
  name: "",
  avatar: "",
  desc: "",
};

export function toDialogueIdentity(user: UserInfo): DialogueIdentity {
  const name = user.user_nickname || user.username || DEFAULT_IDENTITY.name;
  return {
    name,
    avatar:
      user.profile_avatar_text ||
      Array.from(name)[0] ||
      DEFAULT_IDENTITY.avatar,
    desc: user.profile_description || "",
  };
}

function isAvatarUrl(value: string): boolean {
  return (
    /^(https?:|data:|file:|\/)/i.test(value) ||
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(value)
  );
}

function toDialogueMemberIds(members: Conversation["members"]): string[] {
  const ids = (members ?? []).flatMap((member) => {
    if (typeof member === "number" || typeof member === "string") {
      const id = String(member).trim();
      return id ? [id] : [];
    }
    if (!member || typeof member !== "object") return [];

    const id = String(member.id ?? member.agent_id ?? "").trim();
    return id ? [id] : [];
  });

  return Array.from(new Set(ids));
}

const CHARACTER_COLORS = [
  "#5B8DEF",
  "#C24173",
  "#0F9F8F",
  "#D97706",
  "#7C6EE6",
  "#2F855A",
];

function dialogueCharacterColor(id: string): string {
  let hash = 0;
  for (const character of id) {
    hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  }
  return CHARACTER_COLORS[hash % CHARACTER_COLORS.length];
}

export function toDialogueCharacter(
  id: DialogueCharacterId,
  detail: {
    name?: string;
    avatar?: string;
    cover?: string;
    image?: string;
    description?: string;
    category_name?: string;
    Identity?: string;
  },
): DialogueCharacter {
  const name = detail.name?.trim() || "角色";
  const image =
    detail.image?.trim() || detail.avatar?.trim() || detail.cover?.trim() || "";
  const textAvatar = image && !isAvatarUrl(image) ? Array.from(image)[0] : "";

  return {
    id,
    name,
    avatar: textAvatar || Array.from(name)[0] || "角",
    color: dialogueCharacterColor(id),
    tagline:
      detail.description?.trim() ||
      detail.Identity?.trim() ||
      detail.category_name?.trim() ||
      "",
    status: "在线",
    emotion: "自然",
    avatarUrl: image || undefined,
  };
}

export function applyStoryState(
  conversation: DialogueConversation,
  storyState?: null | Record<string, unknown>,
): DialogueConversation {
  if (conversation.type !== "story" || !storyState) return conversation;

  const rawProgress = Number(storyState.progress);
  const chapter = String(storyState.chapter ?? "").trim();

  return {
    ...conversation,
    scene: {
      ...conversation.scene,
      ...(Number.isFinite(rawProgress)
        ? { progress: Math.max(0, Math.min(100, Math.trunc(rawProgress))) }
        : {}),
      ...(chapter ? { chapter } : {}),
    },
  };
}

function toToolRecords(
  tools: Array<{
    id: string;
    name: string;
    arguments: string;
    status?: string;
    result?: string;
  }> = [],
) {
  return tools.map((tool) => ({
    id: tool.id,
    name: tool.name,
    args: tool.arguments,
    label: describeToolCall(tool.name, tool.arguments),
    status:
      tool.status === "running"
        ? ("running" as const)
        : tool.status === "error"
          ? ("error" as const)
          : ("done" as const),
    result: tool.result,
  }));
}

export function toDialogueConversation(
  item: Conversation,
): DialogueConversation {
  if (item.conv_type === 2) {
    return {
      id: item.uuid,
      type: "group",
      title: item.title,
      subtitle: `${item.members?.length ?? 0} 位角色`,
      avatar: item.agent_icon || "群",
      color: "#60A5FA",
      members: toDialogueMemberIds(item.members),
      last: item.last_message_content ?? "",
      time: item.last_message_at ?? "",
      unread: item.unread_count ?? 0,
      messages: [],
    };
  }

  if (item.story_name || item.conv_type === 3) {
    const members = toDialogueMemberIds(item.members).filter(
      (memberId) => memberId !== String(item.agent_id),
    );
    const conversation: DialogueConversation = {
      id: item.uuid,
      type: "story",
      title: item.title,
      subtitle: item.story_name ?? "",
      avatar: item.agent_icon || "剧",
      color: "#A78BFA",
      last: item.last_message_content ?? "",
      time: item.last_message_at ?? "",
      unread: item.unread_count ?? 0,
      scene: {
        chapter: "第一幕",
        mood: "calm",
        progress: 0,
        members,
        choices: toChoicesFromStoryState(item.story_state),
      },
      messages: [],
    };

    return applyStoryState(conversation, item.story_state);
  }

  const agentName = item.agent_name?.trim() || item.title?.trim() || "角色";
  const agentIcon = item.agent_icon?.trim() || "";
  const agentAvatarUrl = agentIcon && isAvatarUrl(agentIcon) ? agentIcon : "";
  const agentAvatar = agentAvatarUrl
    ? Array.from(agentName)[0] || "角"
    : agentIcon || Array.from(agentName)[0] || "角";

  return {
    id: item.uuid,
    type: "roleplay",
    charId: "su",
    agentName,
    agentAvatar,
    agentAvatarUrl,
    agentColor: "#A78BFA",
    agentTagline: item.title || "角色对话",
    last: item.last_message_content ?? "",
    time: item.last_message_at ?? "",
    unread: item.unread_count ?? 0,
    messages: [],
  };
}

export function toDialogueMessages(messages: ChatMessage[]): DialogueMessage[] {
  return (messages ?? []).flatMap((message) => {
    const memoryUsed = Number(message.metadata?.agent_memory_used ?? 0);
    if (message.msg_type === "narration") {
      return [
        {
          id: message.id,
          role: "narration" as const,
          text: message.content,
          memoryUsed: memoryUsed > 0 ? memoryUsed : undefined,
        },
      ];
    }
    if (message.msg_type === "story" && message.metadata) {
      const storyItems: DialogueMessage[] = [];
      const narration = String(message.metadata.narration ?? "").trim();
      if (narration) {
        storyItems.push({
          id: message.id * 1000,
          role: "narration",
          text: narration,
        });
      }
      (message.metadata.dialogue ?? []).forEach((item, index) => {
        const speaker = String(item.speaker ?? "").trim();
        const content = String(item.content ?? "").trim();
        if (!content) return;
        storyItems.push({
          id: message.id * 1000 + index + 1,
          role: "ai",
          charId: `story-${speaker || index}`,
          speakerName: speaker || "角色",
          lines: [content],
        });
      });
      if (memoryUsed > 0) {
        const last = storyItems[storyItems.length - 1];
        if (last && last.role !== "user") last.memoryUsed = memoryUsed;
      }
      if (storyItems.length > 0) return storyItems;
    }
    if (message.role === "user") {
      const legacyAttachmentMatch = message.content.match(
        /\s*\[附件\]\s*([^\n]+)\s*$/u,
      );
      const displayText = legacyAttachmentMatch
        ? message.content.slice(0, legacyAttachmentMatch.index).trim()
        : message.content;
      const images = Array.isArray(message.metadata?.images)
        ? message.metadata.images.filter(
            (path): path is string => typeof path === "string" && Boolean(path),
          )
        : [];
      const fileAttachments = Array.isArray(message.metadata?.files)
        ? message.metadata.files
            .filter(
              (file) =>
                file &&
                typeof file.name === "string" &&
                Boolean(file.name.trim()),
            )
            .map((file) => ({
              name: String(file.name),
              isImage: false,
              fileId:
                typeof file.id === "number" && file.id > 0
                  ? file.id
                  : undefined,
            }))
        : [];
      const attachments = [
        ...images.map((path) => ({
          name: path.split("/").pop() || "图片",
          url: attachUrl(path),
          isImage: true,
        })),
        ...fileAttachments,
      ];
      if (legacyAttachmentMatch?.[1]) {
        const knownNames = new Set(attachments.map((item) => item.name));
        legacyAttachmentMatch[1]
          .split("、")
          .map((name) => name.trim())
          .filter(Boolean)
          .forEach((name) => {
            if (!knownNames.has(name)) {
              attachments.push({ name, isImage: false });
              knownNames.add(name);
            }
          });
      }
      return [
        {
          id: message.id,
          role: "user" as const,
          text: displayText,
          attachments: attachments.length ? attachments : undefined,
        },
      ];
    }
    const imageUrl = message.image_url?.trim();
    return [
      {
        id: message.id,
        role: "ai" as const,
        charId: "su" as const,
        lines: message.content ? [message.content] : [],
        imageUrl: imageUrl || undefined,
        reasoning: message.reasoning_content || undefined,
        tools: toToolRecords(message.tools),
        memoryUsed: memoryUsed > 0 ? memoryUsed : undefined,
      },
    ];
  });
}

export function buildStoryMessages(
  idBase: number,
  narration: string,
  dialogue: unknown,
  streaming = false,
  memoryUsed = 0,
): DialogueMessage[] {
  const storyMessages: DialogueMessage[] = [];
  const narrationText = narration.trim();
  if (narrationText) {
    const narrationMessage: NarrationMessage = {
      id: idBase,
      role: "narration",
      text: narrationText,
    };
    // 流式期间旁白按纯文本渲染，结束后再切到 Markdown，避免每个 chunk 都重新解析
    if (streaming) narrationMessage.streaming = true;
    storyMessages.push(narrationMessage);
  }

  const dialogueItems = Array.isArray(dialogue) ? dialogue : [];
  dialogueItems.forEach((item, index) => {
    const row =
      item && typeof item === "object"
        ? (item as { speaker?: unknown; content?: unknown })
        : {};
    const speaker = String(row.speaker ?? "").trim();
    const content = String(row.content ?? "").trim();
    if (!content) return;
    storyMessages.push({
      id: idBase + index + 1,
      role: "ai",
      charId: `story-${speaker || index}`,
      speakerName: speaker || "角色",
      lines: [content],
      streaming,
    });
  });

  if (memoryUsed > 0) {
    const last = storyMessages[storyMessages.length - 1];
    if (last && last.role !== "user") last.memoryUsed = memoryUsed;
  }

  return storyMessages;
}

export function toStoryChoices(messages: ChatMessage[]): DialogueChoice[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.msg_type !== "story") continue;
    return (message.metadata?.choices ?? [])
      .map((choice) => ({
        id: String(choice.id ?? "").trim(),
        text: String(choice.text ?? "").trim(),
      }))
      .filter((choice) => choice.id && choice.text);
  }
  return [];
}

/**
 * 会话列表接口不带 choices，只带 story_state.last_choices。
 * 每次发送后前端会用列表数据重建会话对象，不从这里还原的话，
 * SSE 刚下发的行动选项会被清空（表现为"刷新后选项才出现"）。
 */
function toChoicesFromStoryState(
  storyState?: null | Record<string, unknown>,
): DialogueChoice[] {
  const raw = storyState?.last_choices;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) =>
      item && typeof item === "object" ? (item as Record<string, unknown>) : {},
    )
    .map((row) => ({
      id: String(row.id ?? "").trim(),
      text: String(row.text ?? "").trim(),
    }))
    .filter((choice) => choice.id && choice.text);
}

export function dialogueMessageText(message?: DialogueMessage): string {
  if (!message) return "";
  return message.role === "ai"
    ? message.lines.join("\n") || (message.imageUrl ? "[图片]" : "")
    : message.text;
}

export function getGeneratedImageUrls(result: ToolResultPayload): string[] {
  if (!IMAGE_TOOL_NAMES.has(result.name)) return [];

  try {
    const payload = JSON.parse(result.content || "{}") as {
      ok?: boolean;
      image_url?: unknown;
    };
    const imageUrl =
      payload.ok && typeof payload.image_url === "string"
        ? payload.image_url.trim()
        : "";
    return imageUrl ? [imageUrl] : [];
  } catch {
    return [];
  }
}

export function getImageGenerationPrompt(text: string): string | null {
  const normalized = text.trim();
  const asksToCreate =
    /^(?:请|麻烦)?(?:帮我|给我)?(?:生成|绘制|制作|创建|画|生图)/i.test(
      normalized,
    );
  const hasImageTarget = /(图片|图像|照片|海报|插画|生图)/i.test(normalized);
  const isDrawCommand = /^(?:请|麻烦)?(?:帮我|给我)?画/i.test(normalized);
  if (!asksToCreate || (!hasImageTarget && !isDrawCommand)) {
    return null;
  }

  const prompt = normalized
    .replace(
      /^(?:请|麻烦)?(?:帮我|给我)?(?:生成|绘制|制作|创建|画)(?:一张|一幅|一个)?(?:图片|图像|照片|海报|插画)?[:：]?\s*/i,
      "",
    )
    .trim();
  return prompt || normalized;
}
