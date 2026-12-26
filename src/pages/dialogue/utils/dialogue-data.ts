import type {
  ChatMessage,
  Conversation,
} from "@/services/api/client-chat";
import type { UserInfo } from "@/services/api/client-user";
import { describeToolCall } from "@/services/agent-tools";
import { isInteractionTool } from "@/services/interaction-tools";
import { attachUrl } from "@/utils/attach";
import { parseTime } from "./format";
import { splitAttachmentMarkers } from "./composer";
import type {
  DialogueChoice,
  DialogueCharacter,
  DialogueCharacterId,
  DialogueConversation,
  DialogueGroupMember,
  DialogueIdentity,
  DialogueMessage,
  NarrationMessage,
} from "../data";

/** 关闭思考时隐藏推理文本，但保留回复正文、工具记录及执行状态。 */
export function applyReasoningVisibility(
  message: DialogueMessage,
  visible: boolean,
): DialogueMessage {
  if (visible || message.role !== "ai" || !message.reasoning) return message;
  return { ...message, reasoning: undefined };
}

export const DEFAULT_IDENTITY: DialogueIdentity = {
  name: "",
  avatar: "",
  desc: "",
};

const MEANINGFUL_TEXT_PATTERN = /[\p{L}\p{N}]/u;
const MAX_ROLEPLAY_BUBBLES = 4;
const QUOTE_DELIMITERS = new Map([
  ["“", "”"],
  ["「", "」"],
  ["『", "』"],
  ['"', '"'],
]);

/**
 * 找到从 start 开始的顶层引号闭合位置。
 * 同一组引号可以嵌套；只有最外层闭合才返回位置。
 */
function findQuotedBlockEnd(source: string, start: number): number {
  const opening = source[start];
  const closing = QUOTE_DELIMITERS.get(opening);
  if (!closing) return -1;

  if (opening === closing) {
    let opened = false;
    for (let index = start; index < source.length; index += 1) {
      if (source[index] !== opening) continue;
      if (opened) return index;
      opened = true;
    }
    return -1;
  }

  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (character === opening) {
      depth += 1;
      continue;
    }
    if (character === closing) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/**
 * 如果整段只由引号台词和空白组成，返回去掉外层引号的台词。
 * 普通正文里的强调引号不参与分段，避免把“有‘手’了”拆成三块。
 */
function readQuotedParagraph(paragraph: string): string[] | null {
  const blocks: string[] = [];
  let cursor = 0;

  while (cursor < paragraph.length) {
    while (cursor < paragraph.length && /\s/u.test(paragraph[cursor])) {
      cursor += 1;
    }
    if (cursor >= paragraph.length) break;
    if (!QUOTE_DELIMITERS.has(paragraph[cursor])) return null;

    const end = findQuotedBlockEnd(paragraph, cursor);
    if (end < 0) return null;
    const content = paragraph.slice(cursor + 1, end).trim();
    if (content && MEANINGFUL_TEXT_PATTERN.test(content)) {
      blocks.push(content);
    }
    cursor = end + 1;
  }

  return blocks.length > 0 ? blocks : null;
}

/**
 * 两段正文是否只是「同一句话被重复推送」，差别仅限句末标点/空白。
 *
 * 工具轮次续写时后端常把上一轮已流出的那句话再发一遍（有时补上了句号），
 * 于是同一句话在时间线上连着出现两次。这里只认「去掉句末标点后完全一致」，
 * 且要求正文足够长，避免把角色刻意重复的「嗯。」「好。」误合并。
 */
export function isPunctuationOnlyRepeat(left: string, right: string): boolean {
  const a = String(left ?? "").trim();
  const b = String(right ?? "").trim();
  if (!a || !b || a === b) return false;
  const stripTail = (value: string) =>
    value.replace(/[\s。．.，,、；;：:！!？?…~～"'”’）)】\]]+$/u, "");
  const keyA = stripTail(a);
  const keyB = stripTail(b);
  return keyA.length >= 4 && keyA === keyB;
}

/**
 * 把一条角色回复拆成聊天气泡段落。
 *
 * 角色回复优先使用引号表达每一段话：每个完整引号内文字对应一个气泡；
 * 引号外内容只作为兼容兜底保留。没有引号时按空行分段。
 */
export function splitDialogueReplySegments(text: string): string[] {
  const source = String(text ?? "").trim();
  if (!source) return [];

  // 先尝试提取引号段落；若没有引号，则按换行符分段（兼容后端流式发送的单 \n）。
  const segments = source
    .split(/\n+/)
    .map((part) => part.trim())
    .filter((part) => part && MEANINGFUL_TEXT_PATTERN.test(part))
    .flatMap((part) => readQuotedParagraph(part) ?? [part]);

  return segments.length > 0 ? segments : [source];
}

/**
 * 同一句话被重复拆成两段（只差句末标点）时只留一条，保留更完整的那句。
 * 后端续写重复推送、或模型自己复述上一句时，都会落到这里。
 */
function dedupeRepeatedSegments(segments: string[]): string[] {
  const result: string[] = [];
  for (const segment of segments) {
    const previous = result[result.length - 1];
    if (previous !== undefined && isPunctuationOnlyRepeat(previous, segment)) {
      result[result.length - 1] =
        previous.length >= segment.length ? previous : segment;
      continue;
    }
    result.push(segment);
  }
  return result;
}

/**
 * 只有简短的口语聊天才拆成多个气泡。
 * 定时任务报告、长文本和 Markdown 文档必须保留在同一个气泡中渲染。
 */
export function toDialogueReplyLines(
  text: string,
  metadata?: Record<string, unknown>,
): string[] {
  const source = String(text ?? "").trim();
  if (!source) return [];

  const isScheduledTask =
    metadata?.trigger_type === "scheduled_task" ||
    metadata?.task_id !== undefined;
  const hasDocumentStructure =
    source.length >= 600 ||
    /^#{1,6}\s/m.test(source) ||
    /(^|\n)\s*\|.+\|\s*(\n|$)/m.test(source) ||
    /```[\s\S]*?```/.test(source);

  return isScheduledTask || hasDocumentStructure
    ? [source]
    : capRoleplayBubbles(
        hoistGeneratedImageSegments(
          dedupeRepeatedSegments(splitDialogueReplySegments(source)),
        ),
      );
}

/**
 * 工具生成的图片固定排在回复文字前面，与发生顺序一致。
 *
 * 存量消息里模型把图片 markdown 写在两段话中间，后端新数据已在落库时
 * 置顶；这里对历史映射再归一化一次，流式、完成、刷新顺序都不翻。
 * 只动独立成段的 ai-generated 工具图，正文里其他图片保持原位。
 */
function hoistGeneratedImageSegments(segments: string[]): string[] {
  const isGeneratedImage = (segment: string) =>
    /^!\[[^\]]*\]\([^)\s]*ai-generated\/[^)\s]*\)$/.test(segment.trim());
  const images = segments.filter(isGeneratedImage);
  if (images.length === 0) return segments;
  return [...images, ...segments.filter((segment) => !isGeneratedImage(segment))];
}

/**
 * 普通角色闲聊最多显示四个气泡。模型偶尔会把内部规划写进正文，
 * 按每个换行无上限拆分会把十几行元话语渲染成十几个气泡；这里把溢出
 * 内容合并到最后一个气泡，既保留信息又不让时间线失控。
 */
function capRoleplayBubbles(segments: string[]): string[] {
  if (segments.length <= MAX_ROLEPLAY_BUBBLES) return segments;

  return [
    ...segments.slice(0, MAX_ROLEPLAY_BUBBLES - 1),
    segments.slice(MAX_ROLEPLAY_BUBBLES - 1).join("\n"),
  ];
}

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

function toDialogueGroupMemberProfiles(
  members: Conversation["members"],
): DialogueGroupMember[] {
  const seen = new Set<string>();
  const profiles: DialogueGroupMember[] = [];
  for (const member of members ?? []) {
    if (typeof member === "number" || typeof member === "string") {
      const id = String(member).trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      profiles.push({ id, name: "", icon: "" });
      continue;
    }
    if (!member || typeof member !== "object") continue;
    const id = String(member.id ?? member.agent_id ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    profiles.push({
      id,
      name: (member.name ?? "").trim(),
      icon: (member.icon ?? "").trim(),
    });
  }
  return profiles;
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
    // 角色卡片要展示「这个人是谁」，描述比 tagline 更完整；
    // tagline 有时只是会话标题（甚至是名字本身），不能当简介用。
    description:
      detail.description?.trim() ||
      detail.Identity?.trim() ||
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

/**
 * 终端命令跑完但退出码非 0 时，旧版本会把它记成 error，结果里那句
 * "Command failed: ..." 只是命令本身，并不是启动失败。历史消息重新载入时
 * 按「已执行」渲染，让 stdout / exit code 正常展示。
 */
function terminalExecExitedWithCode(result?: string): boolean {
  if (!result) return false;
  try {
    const payload = JSON.parse(result) as {
      error?: unknown;
      data?: { exitCode?: unknown; stdout?: unknown; stderr?: unknown };
    };
    const error = typeof payload.error === "string" ? payload.error : "";
    const stdout =
      typeof payload.data?.stdout === "string" ? payload.data.stdout.trim() : "";
    const stderr =
      typeof payload.data?.stderr === "string" ? payload.data.stderr.trim() : "";
    return (
      typeof payload.data?.exitCode === "number" &&
      (error === "" ||
        (error.startsWith("Command failed:") &&
          (stdout !== "" || stderr !== "")))
    );
  } catch {
    return false;
  }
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
  return tools.map((tool) => {
    const finishedWithExitCode =
      tool.name === "terminal_exec" &&
      terminalExecExitedWithCode(tool.result);
    // 历史消息没有可恢复的客户端 Promise；遗留的 running 不能继续显示成加载中。
    // 但服务端已经写回结果时（result 非空），说明它其实跑完了，只是状态没被更新，
    // 这时按完成渲染，避免出现「明明有结果却标已中断」。
    const hasResult =
      typeof tool.result === "string" && tool.result.trim() !== "";
    const needsCity = (() => {
      if (tool.name !== "weather_now" || !hasResult) return false;
      try {
        return (
          JSON.parse(tool.result as string) as { need_city?: unknown }
        ).need_city === true;
      } catch {
        return false;
      }
    })();
    // 人机交互不依赖客户端 Promise 本身。历史里仍在 running 的选择/审批
    // 可以通过原 tool_call_id 恢复并回传结果，不能提前标成“已中断”。
    const interrupted =
      tool.status === "running" && !hasResult && !isInteractionTool(tool.name);
    return {
      id: tool.id,
      name: tool.name,
      args: tool.arguments,
      label: describeToolCall(tool.name, tool.arguments),
      status: interrupted
        ? ("error" as const)
        : tool.status === "error" && !finishedWithExitCode && !needsCity
          ? ("error" as const)
          : ("done" as const),
      result: interrupted
        ? JSON.stringify({
            ok: false,
            interrupted: true,
            error: "页面重新载入后，原工具执行状态已中断",
          })
        : tool.result,
    };
  });
}

function mergeHistoryTools(
  previous: ChatMessage["tools"],
  latest: ChatMessage["tools"],
): ChatMessage["tools"] {
  const merged = new Map<string, NonNullable<ChatMessage["tools"]>[number]>();
  for (const tool of [...(previous ?? []), ...(latest ?? [])]) {
    const key =
      tool.id ||
      `${tool.name}:${tool.arguments}`;
    merged.set(key, tool);
  }
  return merged.size ? Array.from(merged.values()) : undefined;
}

/**
 * 把服务端原始历史整理成页面时间线。
 *
 * 旧客户端会在一次工具循环里重复发送同一条用户消息，中间只产生
 * 空的或尚未收尾的工具消息。页面只合并「同一请求仍处于工具轮」期间的
 * 重复项，保留用户在其他位置主动连续发送的相同文本。
 */
export function normalizeDialogueHistory(
  messages: ChatMessage[],
): ChatMessage[] {
  const normalized: ChatMessage[] = [];
  let pendingTools: ChatMessage["tools"];
  let pendingAnchor: ChatMessage | undefined;
  let lastUserContent: string | undefined;
  let onlyToolRoundsSinceUser = true;

  const flushPendingTools = () => {
    if (!pendingTools?.length || !pendingAnchor) {
      pendingTools = undefined;
      pendingAnchor = undefined;
      return;
    }
    normalized.push({
      ...pendingAnchor,
      content: "",
      reasoning_content: "",
      image_url: undefined,
      tools: pendingTools,
      metadata: {
        ...(pendingAnchor.metadata ?? {}),
        pending_tool_calls: false,
      },
    });
    pendingTools = undefined;
    pendingAnchor = undefined;
  };

  for (const message of messages ?? []) {
    if (message.role === "system") {
      /*
       * 换模型的分隔条要留下。
       *
       * 后端给模型构造历史时会排除 msg_type=model_switch，所以它不会被喂给上游；
       * 这里如果按系统消息整条丢掉，用户翻回上看不出「从这一条开始换了模型」。
       */
      if (
        message.msg_type === "model_switch" ||
        message.msg_type === "voice_call"
      ) {
        normalized.push(message);
      }
      continue;
    }

    const content = String(message.content ?? "");
    const imageUrl = String(message.image_url ?? "");
    const tools = message.tools ?? [];
    const hasStructuredStoryContent =
      message.msg_type === "story" &&
      Boolean(
        message.metadata?.narration ||
          message.metadata?.dialogue?.length,
      );
    const isBlankAssistant =
      message.role === "assistant" &&
      content.trim() === "" &&
      imageUrl.trim() === "" &&
      !hasStructuredStoryContent;

    if (isBlankAssistant) {
      if (tools.length > 0) {
        pendingTools = mergeHistoryTools(pendingTools, tools);
        pendingAnchor = message;
      }
      continue;
    }

    if (message.role === "user") {
      if (
        lastUserContent !== undefined &&
        lastUserContent === content &&
        onlyToolRoundsSinceUser
      ) {
        continue;
      }

      flushPendingTools();
      normalized.push(message);
      lastUserContent = content;
      onlyToolRoundsSinceUser = true;
      continue;
    }

    const nextMessage: ChatMessage = { ...message };
    if (message.role === "assistant" && pendingTools?.length) {
      nextMessage.tools = mergeHistoryTools(
        pendingTools,
        message.tools,
      );
      nextMessage.metadata = {
        ...(message.metadata ?? {}),
        pending_tool_calls: false,
      };
      pendingTools = undefined;
      pendingAnchor = undefined;
    }
    normalized.push(nextMessage);
    onlyToolRoundsSinceUser =
      message.role === "assistant" &&
      message.msg_type === "tool";
  }

  flushPendingTools();

  // 再压一层：连续若干条「只有工具、没有正文」的助手消息合成一块。
  // 一个回合里模型可能连发好几轮工具，不合并的话同一条记录会在时间线上
  // 重复出现（内容还是同一批工具）。
  const collapsed: ChatMessage[] = [];
  for (const message of normalized) {
    const previous = collapsed[collapsed.length - 1];
    const toolOnly =
      message.role === "assistant" &&
      String(message.content ?? "").trim() === "" &&
      String(message.image_url ?? "").trim() === "" &&
      (message.tools?.length ?? 0) > 0;

    if (toolOnly && previous && previous.role === "assistant") {
      previous.tools = mergeHistoryTools(previous.tools, message.tools);
      continue;
    }

    collapsed.push(message);
  }

  return collapsed;
}

export function toDialogueConversation(
  item: Conversation,
): DialogueConversation {
  if (item.conv_type === 2) {
    const memberProfiles = toDialogueGroupMemberProfiles(item.members);
    return {
      id: item.uuid,
      agentId: item.agent_id,
      textModel: item.text_model,
      type: "group",
      title: item.title,
      subtitle: `${item.members?.length ?? 0} 位角色`,
      avatar: item.agent_icon || "群",
      color: "#60A5FA",
      members: memberProfiles.map((member) => member.id),
      memberProfiles,
      last: item.last_message_content ?? "",
      time: item.last_message_at ?? "",
      unread: item.unread_count ?? 0,
      messages: [],
      virtualLifeEnabled: Boolean(item.virtual_life_enabled),
      proactiveEnabled: Boolean(item.proactive_enabled),
    };
  }

  if (item.story_name || item.conv_type === 3) {
    const members = toDialogueMemberIds(item.members).filter(
      (memberId) => memberId !== String(item.agent_id),
    );
    const conversation: DialogueConversation = {
      id: item.uuid,
      agentId: item.agent_id,
      textModel: item.text_model,
      type: "story",
      agentName:
        item.agent_name?.trim() ||
        item.title?.trim() ||
        item.story_name?.trim() ||
        "剧情角色",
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
      virtualLifeEnabled: Boolean(item.virtual_life_enabled),
      proactiveEnabled: Boolean(item.proactive_enabled),
    };

    return applyStoryState(conversation, item.story_state);
  }

  const agentName = item.agent_name?.trim() || item.title?.trim() || "角色";
  // 生效头像统一优先级：专属覆盖 > effective_avatar/agent_icon（后端已按此返回）> 服务器默认。
  const agentIcon =
    item.agent_avatar_override?.trim() ||
    item.effective_avatar?.trim() ||
    item.agent_icon?.trim() ||
    item.agent_avatar_default?.trim() ||
    "";
  const agentAvatarUrl = agentIcon && isAvatarUrl(agentIcon) ? agentIcon : "";
  const agentAvatar = agentAvatarUrl
    ? Array.from(agentName)[0] || "角"
    : agentIcon || Array.from(agentName)[0] || "角";

  return {
    id: item.uuid,
    agentId: item.agent_id,
    textModel: item.text_model,
    type: "roleplay",
    charId: "su",
    agentName,
    agentAvatar,
    agentAvatarUrl,
    agentAvatarOverride: item.agent_avatar_override?.trim() || "",
    agentAvatarDefault: item.agent_avatar_default?.trim() || "",
    agentColor: "#A78BFA",
    agentTagline: item.title || "角色对话",
    last: item.last_message_content ?? "",
    time: item.last_message_at ?? "",
    unread: item.unread_count ?? 0,
    messages: [],
    virtualLifeEnabled: Boolean(item.virtual_life_enabled),
    proactiveEnabled: Boolean(item.proactive_enabled),
  };
}

export function toDialogueMessages(
  messages: ChatMessage[],
  agentId?: number,
): DialogueMessage[] {
  // 旧数据里同一次工具调用可能同时挂在「等待工具」和「最终回答」两条消息上，
  // 这里按 tool_call_id 去重，避免历史消息渲染出重复的审批/工具卡片。
  const seenToolIds = new Set<string>();
  // 历史缓存、分页和实时校正可能以不同顺序拼接；数据库消息 ID 是唯一稳定顺序。
  const chronological = [...messages].sort((left, right) => left.id - right.id);
  return normalizeDialogueHistory(chronological).flatMap((message) => {
    const memoryUsed = Number(message.metadata?.agent_memory_used ?? 0);
    const timestamp = parseTime(message.created_at);
    if (message.msg_type === "model_switch") {
      const metadata = (message.metadata ?? {}) as Record<string, unknown>;
      const from = String(metadata.from_model ?? "").trim();
      const to = String(metadata.to_model ?? "").trim();
      const speaker = String(metadata.speaker_name ?? "").trim();
      // 文案由客户端拼，后端只存事实，以后改措辞不用动历史数据
      const body =
        from && to ? `${from} 切换到 ${to}` : String(message.content ?? "").trim();
      return [
        {
          id: message.id,
          key: `model-switch-${message.id}`,
          role: "narration" as const,
          text: body ? (speaker ? `${speaker}：${body}` : body) : "切换了模型",
          notice: true,
          ...(timestamp !== undefined ? { timestamp } : {}),
        },
      ];
    }
    if (message.msg_type === "voice_call") {
      return [
        {
          id: message.id,
          key: `voice-call-${message.id}`,
          role: "ai" as const,
          agentId,
          charId: "su" as const,
          voiceCall: true,
          lines: [
            String(message.content ?? "").trim() || "语音通话已挂断",
          ],
          ...(timestamp !== undefined ? { timestamp } : {}),
        },
      ];
    }
    if (message.msg_type === "narration") {
      return [
        {
          id: message.id,
          role: "narration" as const,
          text: message.content,
          ...(timestamp !== undefined ? { timestamp } : {}),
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
          key: `story-${message.id}-narration`,
          role: "narration",
          text: narration,
          ...(timestamp !== undefined ? { timestamp } : {}),
        });
      }
      (message.metadata.dialogue ?? []).forEach((item, index) => {
        const speaker = String(item.speaker ?? "").trim();
        const content = String(item.content ?? "").trim();
        if (!content) return;
        storyItems.push({
          id: message.id * 1000 + index + 1,
          key: `story-${message.id}-dialogue-${index}`,
          role: "ai",
          agentId,
          charId: `story-${speaker || index}`,
          speakerName: speaker || "角色",
          lines: [content],
          ...(timestamp !== undefined ? { timestamp } : {}),
        });
      });
      if (memoryUsed > 0) {
        const last = storyItems[storyItems.length - 1];
        if (last && last.role === "ai") last.memoryUsed = memoryUsed;
      }
      if (storyItems.length > 0) return storyItems;
    }
    if (message.role === "user") {
      const images = Array.isArray(message.metadata?.images)
        ? message.metadata.images.filter(
            (path): path is string => typeof path === "string" && Boolean(path),
          )
        : [];
      // 正文里的「[附件] 文件名」是发送时给模型看的标记：展示前拆出来还原成文件卡片，
      // 否则刷新后附件会变成一行正文，和文件卡片重复。
      const { text, files } = splitAttachmentMarkers(message.content);
      // 另一位角色来串门：UI 用独立的「某某来串门」卡片展示，
      // 同时把正文里的 〔某某 来串门〕 前缀去掉，避免重复。
      const visitFromLabel = String(
        message.metadata?.visit_from_label ?? "",
      ).trim();
      const visitFromAgentId = Number(
        message.metadata?.visit_from_agent_id ?? 0,
      );
      const isVisit =
        message.metadata?.visit === true &&
        visitFromLabel !== "" &&
        visitFromAgentId > 0;
      const visitPrefix = isVisit ? `〔${visitFromLabel} 来串门〕` : "";
      const displayText =
        isVisit && text.startsWith(visitPrefix)
          ? text.slice(visitPrefix.length).trim()
          : text;
      const visitAvatar = String(
        message.metadata?.visit_from_avatar ?? "",
      ).trim();
      /*
       * 同一个本地文件会被落库两次：正文里的「[附件] 名」标记（发送时给模型看的）
       * 和 metadata.local_files（桌面工具拿去读的路径）。两处都还原成卡片，
       * 气泡上就会出现两个一模一样的文件，像是传了两遍。这里按文件名去重。
       */
      const attachmentFileNames = [...files];
      const seenAttachmentNames = new Set(attachmentFileNames);
      if (Array.isArray(message.metadata?.local_files)) {
        for (const file of message.metadata.local_files) {
          const name = String(file?.name ?? "").trim();
          if (!name || seenAttachmentNames.has(name)) continue;
          seenAttachmentNames.add(name);
          attachmentFileNames.push(name);
        }
      }
      const attachments = [
        ...images.map((path) => ({
          name: path.split("/").pop() || "图片",
          url: attachUrl(path),
          isImage: true,
        })),
        ...attachmentFileNames.map((name) => ({ name, isImage: false })),
      ];
      return [
        {
          id: message.id,
          role: "user" as const,
          text: displayText,
          ...(timestamp !== undefined ? { timestamp } : {}),
          attachments: attachments.length ? attachments : undefined,
          ...(isVisit
            ? {
                visitFrom: {
                  label: visitFromLabel,
                  ...(visitAvatar
                    ? { avatarUrl: attachUrl(visitAvatar) }
                    : {}),
                },
              }
            : {}),
        },
      ];
    }
    const imageUrl = message.image_url?.trim();
    return [
      {
        id: message.id,
        role: "ai" as const,
        agentId,
        charId: "su" as const,
        ...(timestamp !== undefined ? { timestamp } : {}),
        lines: toDialogueReplyLines(message.content, message.metadata),
        imageUrl: imageUrl || undefined,
        reasoning: message.reasoning_content || undefined,
        webSearch: message.metadata?.web_search,
        pendingToolCalls: message.metadata?.pending_tool_calls === true,
        tools: toToolRecords(message.tools).filter((tool) => {
          if (seenToolIds.has(tool.id)) return false;
          seenToolIds.add(tool.id);
          return true;
        }),
        memoryUsed: memoryUsed > 0 ? memoryUsed : undefined,
        video:
          message.metadata?.video &&
          typeof message.metadata.video.url === "string" &&
          message.metadata.video.url.trim() !== ""
            ? message.metadata.video
            : undefined,
        pointsConsumed:
          typeof message.points_consumed === "number" &&
          Number.isFinite(message.points_consumed)
            ? message.points_consumed
            : undefined,
        remainingPoints:
          typeof message.metadata?.remaining_points === "number" &&
          Number.isFinite(message.metadata.remaining_points)
            ? message.metadata.remaining_points
            : undefined,
        // 后端落库时写进 metadata 的本轮耗时（与 llm_logs 的 total_ms 同源）
        // typeof NaN 也是 "number"，必须再判有限值，否则气泡会渲染「耗时 NaN」。
        elapsedMs:
          typeof message.metadata?.elapsed_ms === "number" &&
          Number.isFinite(message.metadata.elapsed_ms)
            ? message.metadata.elapsed_ms
            : undefined,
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
    if (last && last.role === "ai") last.memoryUsed = memoryUsed;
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

/**
 * 消息的稳定标识：优先用拆分时写入的 key，否则回退到数值 id。
 *
 * 一条剧情消息会拆成「旁白 + 多条对白」，数值 id 由 `消息ID * 1000 + 序号` 生成，
 * 可能与另一条普通消息的真实 id 撞号（例如 id=5 的剧情 → 5000，撞上 id=5000 的消息）。
 * 渲染 key 与按 id 去重都应当走这里。
 */
export function dialogueMessageKey(message: DialogueMessage): string {
  return message.key ?? String(message.id);
}

export function dialogueMessageText(message?: DialogueMessage): string {
  if (!message) return "";
  return message.role === "ai"
    ? message.lines.join("\n") || (message.imageUrl ? "[图片]" : "")
    : message.text;
}

/** 结束会话中所有未完成的气泡，避免请求异常后光标或生成态一直停留。 */
export function endDialogueStreaming(
  messages: DialogueMessage[],
  preserveRunningTools = false,
): DialogueMessage[] {
  let changed = false;
  const next = messages.map((message) => {
    if (message.role === "user") return message;
    const tools = message.role === "ai" ? message.tools : undefined;
    const hasRunningTools = tools?.some((tool) => tool.status === "running");
    // 提示行没有流式态，保持原样
    if (!message.streaming && !hasRunningTools) return message;
    changed = true;
    return {
      ...message,
      streaming: false,
      ...(hasRunningTools && !preserveRunningTools
        ? {
            tools: tools?.map((tool) =>
              tool.status === "running"
                ? {
                    ...tool,
                    status: "error" as const,
                    result:
                      tool.result ||
                      JSON.stringify({
                        ok: false,
                        interrupted: true,
                        error: "对话已结束，工具执行被中断",
                      }),
                  }
                : tool,
            ),
          }
        : {}),
    };
  });
  return changed ? next : messages;
}

