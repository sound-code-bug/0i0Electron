import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { message } from "@/components/ui/message";
import { getClientToken } from "@/services/api";
import {
  getConversationMessages,
  getConversations,
  getLifeActivity,
  parseSSEStream,
  recordVoiceCallEnd as persistVoiceCallEnd,
  streamChat,
  type Conversation,
  type DialogueVideo,
  type HomeContextBinding,
  type ToolResultPayload,
} from "@/services/api/client-chat";
import {
  buildAgentRoundTools,
  buildAgentToolContext,
  buildSkillCatalogForRound,
  composeProgressiveToolset,
  executeAgentToolCall,
  finalizeAgentToolRound,
  toolResultFailed,
  toolResultSucceeded,
} from "@/services/dialogue-agent-loop";
import { finishComputerUseTask } from "@/services/computer-use-recorder";
import { isObviousFastChat } from "@/services/fast-chat";
import {
  getDialogueToolDefs,
  isDesktopControlRequest,
} from "@/services/dialogue-toolset";
import { appendLoadedCapabilityTools, appendSelfBuiltTools } from "@/services/agent-loop-tools";
import { toToolIdsPayloadAsync } from "@/services/tool-id-map";
import { DESKTOP_CONTROL_TOOL_NAMES } from "@/services/desktop-control-tools";
import { canSendPrivateImages } from "@/services/private-image-policy";
import { isExecutionFirstMode } from "@/services/execution-first-mode";
import { collectWorkspaceMap } from "@/services/workspace-map";
import {
  isSilentDesktopVisionTool,
} from "@/services/desktop-vision";
import {
  formatImageStrategy,
  refineImageStrategy,
  resolveImageEdit,
  resolveImageFollowUp,
  resolveImageStrategy,
} from "@/services/image-strategy";
import { ConversationRequestRegistry } from "../utils/conversation-request-registry";
import { syncClientReplyToWechat } from "@/services/wechat-sync";
import {
  collectAttachmentFileIds,
  collectAttachmentLocalFiles,
  resolveAttachmentImages,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import type {
  DialogueCharacterId,
  DialogueConversation,
  DialogueMessage,
} from "../data";
import { buildOutgoingMessage, splitAttachmentMarkers } from "../utils/composer";
import {
  applyStoryState,
  buildStoryMessages,
  dialogueMessageText,
  endDialogueStreaming,
  toDialogueMessages,
  toDialogueReplyLines,
} from "../utils/dialogue-data";
import { toRunningRecord } from "../utils/sse-reducer";
import {
  createDsmlStreamFilter,
  createToolPreambleStreamFilter,
  createLegacyToolCallStreamFilter,
  createSelectCapabilityTagStreamFilter,
  splitDsmlText,
} from "@/utils/dsml";
import { extractToolHistoryReply } from "../utils/tool-history";
import { pendingVoiceReply } from "../components/VoiceReply";
import { stripImageMarkdownByUrl } from "@/utils/markdown";
import { mergeLoadedDialogueMessages } from "../utils/history";
import {
  applyStageEvent,
  createPreviewStages,
  describeToolActivity,
  stageKeyForRound,
  stagesFromStart,
} from "../utils/process-stage";
import type { ProcessStage, ToolRecord } from "../types";
import {
  estimateLivePoints,
  estimateTokens,
  readLiveBilling,
  type LiveBilling,
} from "../utils/live-billing";
import { toolCallSignature } from "../utils/tool-loop";
import { useAuthStore } from "@/stores/authStore";
import { getClientRuntimeContext } from "@/services/client-context";
import {
  agentSoulKey,
  loadAgentMemory,
} from "@/services/agent-memory";
import { distillSoul, tickTurn } from "@/services/soul-distill";
import { enqueueLearn } from "@/services/hermes-memory";
import { shouldDistillSkill } from "@/services/skill-distill";
import {
  captureCameraSessionFrame,
  getCameraSessionSnapshot,
} from "@/services/camera-session";
import {
  buildRequestForTool,
  isInteractionTool,
  serializeInteractionResult,
  useInteractionSnapshot,
  type InteractionResult,
} from "@/services/interaction-tools";

import { loadIdentityContext } from "@/services/skill-runtime";
import { FINISH_TURN_TOOL_NAME } from "@/services/agent-tools";
import {
  buildChatUserModel,
  conversationModelKey,
} from "@/stores/modelStore";
import { urlToDataUrl } from "@/utils/image-reference";
import {
  isPrivateChatImage,
  loadChatImageDataUrl,
} from "@/services/chat-images";
import {
  claimsUnverifiedVideoWork,
  isExplicitVideoRequest,
} from "../utils/video-intent";
import {
  buildSupervisionEvent,
  type SupervisionEvent,
} from "@/services/supervision";

import { effectiveBodyProfile } from "@/utils/body-profile";

/**
 * 可以并发执行的只读工具。
 *
 * 只放「不产生副作用、也不参与跨调用状态判断」的调用：
 * - 不包含 desktop_peek：本轮只允许截一次屏，两个并发会互相看不见标记
 * - 不包含 generate_*：本轮只允许出一张图，判断依赖前一条的执行结果
 * - 不包含写入 / 终端 / 桌面控制：顺序和副作用都有意义
 * 这些工具最多只会命中「重复失败」拦截，不涉及出图、桌面任务这些状态。
 */
const PARALLEL_SAFE_TOOL_NAMES = new Set([
  "desktop_read_file",
  "desktop_list_dir",
  "desktop_search_files",
  "web_search",
  "web_fetch",
]);

/**
 * 每个会话最近一次用户发送的图片（data URL）。
 * 后续「照着这件衣服再生成」时，输入框里已经没有附件了，需要从这里取参考图。
 */
const lastUserImagesByConversation = new Map<string, string[]>();
/**
 * 同一批附图 + 各自用途。素材库选的图自带维度（garment/action/scene…），
 * 直接粘贴的图记成 `other`，由出图工具按画面特征再判一次。
 */
const lastUserImageRefsByConversation = new Map<
  string,
  Array<{ type: string; image: string }>
>();

/** 参考图缓存上限：只保留最近 20 个会话，避免长聊无限占用内存 */
const MAX_CONVERSATION_IMAGE_CACHE = 20;

function rememberConversationImages(
  conversationId: string,
  images: string[],
  refs: Array<{ type: string; image: string }> = [],
): void {
  if (!conversationId) return;
  const keptImages = images.slice(0, 4);
  const keptRefs = (
    refs.length > 0
      ? refs
      : keptImages.map((image) => ({ type: "other", image }))
  ).slice(0, 4);
  // LRU：先删后插，把刚用到的会话移到末尾
  lastUserImagesByConversation.delete(conversationId);
  lastUserImagesByConversation.set(conversationId, keptImages);
  lastUserImageRefsByConversation.delete(conversationId);
  lastUserImageRefsByConversation.set(conversationId, keptRefs);
  while (lastUserImagesByConversation.size > MAX_CONVERSATION_IMAGE_CACHE) {
    const oldest = lastUserImagesByConversation.keys().next().value;
    if (oldest === undefined) break;
    lastUserImagesByConversation.delete(oldest);
    lastUserImageRefsByConversation.delete(oldest);
  }
}

function getLastUserImages(conversationId: string): string[] {
  const images = lastUserImagesByConversation.get(conversationId);
  if (!images) return [];
  lastUserImagesByConversation.delete(conversationId);
  lastUserImagesByConversation.set(conversationId, images);
  return images;
}

function getLastUserImageRefs(
  conversationId: string,
): Array<{ type: string; image: string }> {
  const refs = lastUserImageRefsByConversation.get(conversationId);
  if (!refs) return [];
  lastUserImageRefsByConversation.delete(conversationId);
  lastUserImageRefsByConversation.set(conversationId, refs);
  return refs;
}

/** 清理参考图缓存：传会话 id 只清该会话，不传清空全部（会话删除 / 登出时调用） */
export function clearLastUserImages(conversationId?: string): void {
  if (!conversationId) {
    lastUserImagesByConversation.clear();
    lastUserImageRefsByConversation.clear();
    return;
  }
  lastUserImagesByConversation.delete(conversationId);
  lastUserImageRefsByConversation.delete(conversationId);
}

/**
 * 从对话历史里收集最近出现过的素材库参考图（姿势/服装/场景等）。
 *
 * 用户说「穿那个衣服、摆这个姿势」时，那些图是之前 AI 通过素材库发出来的，
 * 不在本轮 userImages 里。这里按素材路径里的维度归类，供出图时作为
 * action / garment 参考图一起发给图片模型。
 */
export function collectHistoryReferenceImages(
  messages: DialogueMessage[],
): Array<{ type: string; url: string }> {
  const found: Array<{ type: string; url: string }> = []
  const seen = new Set<string>()
  /* 最近一张 AI 生成图单独记一份：用户说「把刚才那张改成…」时它就是修图底图 */
  let latestGenerated = ''
  for (let i = messages.length - 1; i >= 0 && found.length < 4; i -= 1) {
    const message = messages[i]
    const lines =
      message.role === "ai"
        ? message.lines
        : message.role === "narration"
          ? [message.text]
          : [];
    for (const line of lines) {
      for (const match of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
        const url = match[1];
        // 素材库路径自带维度：attach/reference/<type>/xxx.webp
        const type = (/\/reference\/([a-z]+)\//i.exec(url)?.[1] ?? "").toLowerCase();
        if (!type) {
          // AI 自己出过的图（attach/... 或外链）：修图时用作底图
          if (message.role === "ai" && latestGenerated === "") latestGenerated = url;
          continue;
        }
        if (seen.has(type)) continue;
        seen.add(type);
        found.push({ type, url });
        if (found.length >= 4) break;
      }
      if (found.length >= 4) break;
    }
  }
  if (latestGenerated !== "" && !seen.has("generated")) {
    found.push({ type: "generated", url: latestGenerated });
  }
  return found;
}

/**
 * 从会话历史里取回用户最近一次发的图，转成 dataURL。
 *
 * 出图工具（generate_selfie / generate_image）在 use_user_image 或需要
 * 服装参考时必须拿到像素，而这份缓存是模块级 Map，刷新页面就清空。
 * 用户说「穿昨天那件再拍一张」时本轮没有新图，缓存又空了，工具只能
 * 回一句「请重新发送参考图」——所以这里退到历史消息里找。
 *
 * 只取最近一条带图的用户消息，最多 4 张；单张加载失败不影响其余。
 */
async function recoverRecentUserImages(
  messages: DialogueMessage[] | undefined,
): Promise<string[]> {
  if (!messages?.length) return [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const item = messages[index];
    if (item.role !== "user") continue;
    const urls: string[] = [];
    for (const attachment of item.attachments ?? []) {
      if (!attachment.isImage || !attachment.url) continue;
      urls.push(attachment.url);
      if (urls.length >= 4) break;
    }
    if (urls.length === 0) continue;
    // 并发读取，保持 urls 顺序；单张失败返回 null 后过滤，不影响其余。
    const dataUrls = (
      await Promise.all(
        urls.map(async (url) => {
          try {
            // 私有聊天图片（attach/private-chat）要带登录态取；
            // 公开附件仍然走原来的直链转换。
            const dataUrl = isPrivateChatImage(url)
              ? await loadChatImageDataUrl(url)
              : await urlToDataUrl(url);
            return dataUrl.startsWith("data:image/") ? dataUrl : null;
          } catch {
            // 单张加载失败（文件被清理、代理不可达）不影响其余
            return null;
          }
        }),
      )
    ).filter((value): value is string => value !== null);
    return dataUrls;
  }
  return [];
}

const DESKTOP_CONTINUATION_PATTERN =
  /^(?:(?:那|你|再|帮我|麻烦)\s*)*(?:可以|行|好|嗯|对(?:的|呀|啊)?|是(?:的|啊)?|没错|继续|再来|再试(?:一次|一下|试)?|试试(?:看)?|重试(?:一次|一下)?|重新(?:打开|试)(?:一次|一下)?|打开|弄一下|修一下|按这个|照这个|就这样)(?:来|做|吧|呀|啊|呢|哦|看看|试试|一次|一下|的|[。！？!?，,\s])*$/i;

const DESKTOP_STOP_PATTERN =
  /^(?:(?:先|暂时)\s*)?(?:停|停止|停下|结束|取消|算了|不用了|不做了|完成了?|已完成|做好了|可以了)(?:吧|呀|啊|呢|哦|[。！？!?，,\s])*$/i;

const DESKTOP_FOLLOW_UP_PATTERN =
  /为什么|因为什么|怎么办|怎么回事|怎么会|原因|找不到|没找到|失败|不行|再看看|查一下|确认一下|重新查|重新看/i;

const DESKTOP_TASK_TTL_MS = 60 * 60 * 1000;
const DESKTOP_TASK_STORAGE_KEY = "0i0.desktop-task-state.v1";

interface DesktopTaskState {
  goal: string;
  startedAt: number;
  updatedAt: number;
  successfulActions: number;
}

function isDesktopContinuation(text: string): boolean {
  return DESKTOP_CONTINUATION_PATTERN.test(String(text ?? "").trim());
}

function isDesktopStopRequest(text: string): boolean {
  return DESKTOP_STOP_PATTERN.test(String(text ?? "").trim());
}

function isDesktopFollowUpQuestion(text: string): boolean {
  return DESKTOP_FOLLOW_UP_PATTERN.test(String(text ?? "").trim());
}

function isComputerControlTool(name: string): boolean {
  // computer_use 开启真实桌面会话；其余动作由 desktop-control-tools 维护。
  return name === "computer_use" || DESKTOP_CONTROL_TOOL_NAMES.has(name);
}

function isDesktopExecutionRequest(text: string): boolean {
  const value = String(text ?? "").trim();
  if (!isDesktopControlRequest(value)) return false;
  const asksCapability =
    /(?:能不能|可不可以|可以|会不会|是否会|能).{0,8}(?:操作|控制).{0,4}(?:电脑|桌面)/i.test(
      value,
    );
  const hasConcreteAction =
    /打开|启动|运行|点开|唤起|切到|换到|放到|提到|输入|点击|发送|发给|操作一下|帮我操作|你来操作/i.test(
      value,
    );
  return !asksCapability || hasConcreteAction;
}

function dialogueMessageSignature(message: DialogueMessage): string {
  return `${message.role}\u0000${dialogueMessageText(message).trim()}`;
}

/**
 * 服务端历史与本地消息的增量合并。
 *
 * 回复完成后拿到的服务端历史只作为「已落库」的权威版本，不能整体替换 messages：
 * - 服务端已有同文/同 id 的消息时以服务端为准（去重）；
 * - 保留本地尚未落库的乐观消息（负 id 的刚发送用户气泡）与 streaming 末尾消息；
 * - 保留本地已加载的更早历史（分页加载过、不在本次 60 条窗口内的消息）。
 */
function mergeServerHistory(
  localMessages: DialogueMessage[],
  serverMessages: DialogueMessage[],
  suppressedSignatures?: Set<string>,
): DialogueMessage[] {
  // 失败轮次的旧回复不进时间线：用户已经重发，它夹在两条用户消息中间。
  const visibleServerMessages = suppressedSignatures?.size
    ? serverMessages.filter(
        (m) =>
          m.role !== "ai" ||
          !suppressedSignatures.has(dialogueMessageSignature(m)),
      )
    : serverMessages;
  // 乐观消息 / streaming 末尾消息的去重与保留复用历史加载的同一套规则
  const merged = mergeLoadedDialogueMessages(visibleServerMessages, localMessages);

  const serverIds = new Set(
    visibleServerMessages.map((message) => message.id),
  );
  const serverSignatures = new Set(
    visibleServerMessages.map(dialogueMessageSignature),
  );
  const serverTimestamps = visibleServerMessages
    .map((message) => message.timestamp)
    .filter((value): value is number => typeof value === "number" && value > 0);
  if (serverTimestamps.length === 0) return merged;
  const earliestServerTimestamp = Math.min(...serverTimestamps);

  // 比服务端窗口更早的本地历史：mergeLoadedDialogueMessages 会丢弃，需要单独前置
  const olderLocal = localMessages.filter((message) => {
    if (message.id <= 0 || serverIds.has(message.id)) return false;
    if ("streaming" in message && message.streaming === true) return false;
    if (serverSignatures.has(dialogueMessageSignature(message))) return false;
    return (
      typeof message.timestamp === "number" &&
      message.timestamp > 0 &&
      message.timestamp < earliestServerTimestamp
    );
  });
  if (olderLocal.length === 0) return merged;

  return [...olderLocal, ...merged];
}

function loadDesktopTasks(): Map<string, DesktopTaskState> {
  const tasks = new Map<string, DesktopTaskState>();
  if (typeof window === "undefined") return tasks;
  try {
    const raw = window.localStorage.getItem(DESKTOP_TASK_STORAGE_KEY);
    if (!raw) return tasks;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    for (const [conversationId, value] of Object.entries(parsed)) {
      if (!conversationId || !value || typeof value !== "object") continue;
      const row = value as Record<string, unknown>;
      const updatedAt = Number(row.updatedAt);
      const startedAt = Number(row.startedAt);
      if (
        !Number.isFinite(updatedAt) ||
        !Number.isFinite(startedAt) ||
        now - updatedAt > DESKTOP_TASK_TTL_MS
      ) {
        continue;
      }
      tasks.set(conversationId, {
        goal: String(row.goal ?? ""),
        startedAt,
        updatedAt,
        successfulActions: Math.max(
          0,
          Math.trunc(Number(row.successfulActions) || 0),
        ),
      });
    }
  } catch {
    // Corrupt local state must not block chat.
  }
  return tasks;
}

function persistDesktopTasks(tasks: Map<string, DesktopTaskState>): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const payload: Record<string, DesktopTaskState> = {};
    for (const [conversationId, task] of tasks) {
      if (now - task.updatedAt <= DESKTOP_TASK_TTL_MS) {
        payload[conversationId] = task;
      }
    }
    if (Object.keys(payload).length > 0) {
      window.localStorage.setItem(
        DESKTOP_TASK_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } else {
      window.localStorage.removeItem(DESKTOP_TASK_STORAGE_KEY);
    }
  } catch {
    // Storage quota/privacy errors must not interrupt desktop execution.
  }
}

interface QueuedDialogueMessage {
  id: string;
  conversationId: string;
  text: string;
  attachments: ComposerAttachment[];
  skillIds: number[];
  contextBindings: HomeContextBinding[];
  createdAt: number;
  /** generating=正在生成所以排队；sleeping=她睡着了，等醒来再发 */
  reason: "generating" | "sleeping";
  /** insert=先显示在当前对话里；wait=只保留在队列中 */
  mode: "insert" | "wait";
  /** insert 模式预先插入的用户消息 ID，续发时据此避免重复上屏 */
  insertedMessageId?: number;
}

interface ConversationThinkingState {
  character: DialogueCharacterId | null;
  reasoning: string;
  tools: ToolRecord[];
  stages: ProcessStage[];
  startedAt: number | null;
}

const PENDING_CONVERSATION_KEY = "__pending_conversation__";

/**
 * 乐观消息 ID 必须全局唯一：hook 重挂载或页面重载后 ref 会回到初始值，
 * 若仍以 -1 起步就会和上一次留下的 -1 消息撞 key。这里用「时间戳 + 自增」
 * 生成负数 ID，保证跨对话、跨挂载、跨刷新都不重复。
 */
let optimisticMessageSeq = 0;
function createOptimisticMessageId(): number {
  optimisticMessageSeq += 1;
  return -(Date.now() * 1000 + (optimisticMessageSeq % 1000));
}

function emptyThinkingState(): ConversationThinkingState {
  return {
    character: null,
    reasoning: "",
    tools: [],
    stages: [],
    startedAt: null,
  };
}

function resolveStateAction<T>(value: SetStateAction<T>, current: T): T {
  return typeof value === "function"
    ? (value as (previous: T) => T)(current)
    : value;
}

/** 队列面板只需要展示这些字段，附件只给数量。 */
export interface QueuedMessagePreview {
  id: string;
  text: string;
  createdAt: number;
  attachmentCount: number;
  reason: "generating" | "sleeping";
  mode: "insert" | "wait";
}

interface UseDialogueChatOptions {
  activeId: string;
  active?: DialogueConversation;
  setActiveId: Dispatch<SetStateAction<string>>;
  setConversations: Dispatch<SetStateAction<DialogueConversation[]>>;
  mergeServerConversations: (items: Conversation[]) => void;
  ensurePendingConversation: () => Promise<string | null>;
  isWechatConversation: boolean;
  speaking: DialogueCharacterId;
  agentName?: string;
  streamMode: boolean;
  /** 思考模式：默认关闭，只有用户主动打开才会请求推理并展示思考过程 */
  thinkingMode: boolean;
  /** 当前会话是否开启虚拟生命（按会话独立） */
  lifeEnabled: boolean;
  /** 是否允许虚拟生命只读看一眼当前电脑屏幕（按会话独立） */
  computerAwarenessEnabled: boolean;
  /** 当前角色模型的能力开关：决定本轮是否上报工具、是否剔除联网检索工具 */
  capabilities?: {
    functionCall?: boolean;
    webSearch?: boolean;
    /** 模型能不能读图：false 时不下发「看电脑」这类截图工具 */
    vision?: boolean;
    loaded?: boolean;
  };
  capabilitiesAgentId?: number;
}

export function useDialogueChat({
  activeId,
  active,
  setActiveId,
  setConversations,
  mergeServerConversations,
  ensurePendingConversation,
  isWechatConversation,
  speaking,
  agentName,
  streamMode,
  thinkingMode,
  lifeEnabled,
  computerAwarenessEnabled,
  capabilities,
  capabilitiesAgentId,
}: UseDialogueChatOptions) {
  // 活跃生成状态按 conversationId 隔离。两个对话并行时，切换界面不会
  // 用后一个对话的思考状态覆盖前一个对话的运行状态。
  const [thinkingByConversation, setThinkingByConversation] = useState<
    Record<string, ConversationThinkingState>
  >({});
  const updateConversationThinking = useCallback(
    (
      conversationId: string,
      updater: (
        current: ConversationThinkingState,
      ) => ConversationThinkingState,
    ) => {
      if (!conversationId) return;
      setThinkingByConversation((current) => ({
        ...current,
        [conversationId]: updater(
          current[conversationId] ?? emptyThinkingState(),
        ),
      }));
    },
    [],
  );
  const clearConversationThinking = useCallback((conversationId: string) => {
    if (!conversationId) return;
    setThinkingByConversation((current) => {
      if (!(conversationId in current)) return current;
      const next = { ...current };
      delete next[conversationId];
      return next;
    });
  }, []);
  const [sendingIds, setSendingIds] = useState<Set<string>>(() => new Set());
  const [initialDesktopTasks] = useState(loadDesktopTasks);
  // 同一句话刚刚出过图：跨「重发的同一轮」也拦住重复生成。
  // 只靠单次 send 内部的标志位不够——客户端把同一句当成新轮重发时会重置。
  const generatedImageTurnRef = useRef<{ key: string; at: number } | null>(
    null,
  );
  const desktopTasksRef = useRef<Map<string, DesktopTaskState>>(
    initialDesktopTasks,
  );
  const getActiveDesktopTask = useCallback((conversationId: string) => {
    if (!conversationId) return null;
    const task = desktopTasksRef.current.get(conversationId);
    if (!task) return null;
    if (Date.now() - task.updatedAt > DESKTOP_TASK_TTL_MS) {
      desktopTasksRef.current.delete(conversationId);
      persistDesktopTasks(desktopTasksRef.current);
      return null;
    }
    return task;
  }, []);
  /**
   * 本轮对话结束（成功、报错或为空）后，必须释放仍在屏幕上的电脑控制。
   * 否则模型已经结束回复，红框和“正在操作电脑”状态仍会停留，用户却已经
   * 可以继续对话。控制动作本身仍在执行时不会走到这里；工具循环结束后才收尾。
   */
  const closeDesktopControlForConversation = useCallback(
    (conversationId: string) => {
      if (!conversationId || !desktopTasksRef.current.has(conversationId)) {
        return;
      }
      desktopTasksRef.current.delete(conversationId);
      persistDesktopTasks(desktopTasksRef.current);
      void window.desktopControl?.stop().catch(() => undefined);
    },
    [],
  );
  const isSending = activeId ? sendingIds.has(activeId) : false;
  const activeThinking = activeId
    ? thinkingByConversation[activeId]
    : undefined;
  const hasActiveConversationStatus = Boolean(activeThinking);
  const activeThinkingTools = activeThinking?.tools ?? [];
  const interactionSnapshot = useInteractionSnapshot();
  const waitingInteractionIds = new Set(
    Object.values(interactionSnapshot.pending)
      .map((request) => request.conversationId)
      .filter((conversationId): conversationId is string => Boolean(conversationId)),
  );
  const waitingForInteraction =
    Object.values(interactionSnapshot.pending).some(
      (request) =>
        !request.conversationId || request.conversationId === activeId,
    );
  // The agent loop stays alive so it can continue after the answer, but the
  // composer must leave the "generating" state while waiting for the user.
  const isSendingVisual = isSending && !waitingForInteraction;
  const markSending = useCallback((conversationId: string) => {
    if (!conversationId) return;
    setSendingIds((current) => {
      if (current.has(conversationId)) return current;
      const next = new Set(current);
      next.add(conversationId);
      return next;
    });
  }, []);
  const clearSending = useCallback((conversationId: string) => {
    if (!conversationId) return;
    setSendingIds((current) => {
      if (!current.has(conversationId)) return current;
      const next = new Set(current);
      next.delete(conversationId);
      return next;
    });
  }, []);
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessagePreview[]>([]);
  const [followSignal, setFollowSignal] = useState(0);
  /** 服务端虚拟生命快照：关系阶段 / 心情 / 可用性 / 当前生活场景（只用于展示） */
  const [personaSnapshot, setPersonaSnapshot] = useState<{
    stage?: string;
    mood?: string;
    availability?: string;
    scene?: string;
    sceneNote?: string;
    sceneText?: string;
  } | null>(null);
  /** 当前会话的虚拟生命开关，发送/排队时始终读取最新值 */
  const lifeEnabledRef = useRef(lifeEnabled);
  lifeEnabledRef.current = lifeEnabled;
  /** 电脑感知开关同样在发送时读取最新值，避免切换会话后沿用旧授权。 */
  const computerAwarenessEnabledRef = useRef(computerAwarenessEnabled);
  computerAwarenessEnabledRef.current = computerAwarenessEnabled;
  /**
   * 当前角色模型的能力开关（后台配置）。发送时读最新值：
   * 关闭工具调用后不再构建/上报工具，关闭联网查询后剔除检索类工具。
   * 未拿到能力结果（capabilities 为空）时按全部可用处理。
   */
  const capabilitiesRef = useRef(capabilities);
  capabilitiesRef.current = capabilities;
  const [readyCapabilitiesKey, setReadyCapabilitiesKey] = useState("");
  const readyCapabilitiesWaiters = useRef<Array<() => void>>([]);
  const capabilitiesKey = `${capabilitiesAgentId ?? ""}:${capabilities?.functionCall}:${capabilities?.webSearch}`;
  useEffect(() => {
    if (capabilities?.loaded === false) return;
    setReadyCapabilitiesKey(capabilitiesKey);
    const waiters = readyCapabilitiesWaiters.current.splice(0);
    for (const resolve of waiters) resolve();
  }, [capabilitiesKey, capabilities?.loaded]);
  /**
   * 发送前确认拿到当前角色的能力。刚切换角色时先读到的可能是上一角色的开关；
   * 等能力请求返回后再组工具，后端开关关闭时仍会再次拒绝。
   */
  const waitForCapabilities = () => {
    if (capabilitiesRef.current?.loaded !== false) return Promise.resolve();
    return new Promise<void>((resolve) => {
      if (readyCapabilitiesKey === capabilitiesKey) return resolve();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };
      /*
       * 能力接口只是用来决定工具开关；拿不到时应按默认能力继续发送。
       * 没有超时的话，请求挂起或事件丢失会让消息永远停在发送前，
       * 用户连自己的气泡都看不到。
       */
      const timer = window.setTimeout(() => {
        const waiters = readyCapabilitiesWaiters.current;
        const index = waiters.indexOf(finish);
        if (index >= 0) waiters.splice(index, 1);
        finish();
      }, 1200);
      readyCapabilitiesWaiters.current.push(finish);
      window.dispatchEvent(new CustomEvent("client-capabilities-refresh", { detail: { agentId: capabilitiesAgentId } }));
    });
  };
  const toolOptionFlags = () => ({
    // fail-closed：能力未知/未加载时不下发工具，避免超时按全开。
    functionCallEnabled: capabilitiesRef.current?.loaded !== false && capabilitiesRef.current?.functionCall === true,
    webSearchEnabled: capabilitiesRef.current?.loaded !== false && capabilitiesRef.current?.webSearch === true,
  });
  /** 睡着时先不请求模型；等她醒来再发。 */
  const sleepingRef = useRef(false);
  sleepingRef.current =
    lifeEnabled && personaSnapshot?.availability === "asleep";
  /**
   * 请求锁按 conversationId 隔离：同一个对话仍只允许一个生成任务，
   * 不同对话可以同时持有各自的 SSE 连接。
   */
  const requestRegistryRef = useRef(new ConversationRequestRegistry());
  const activeIdRef = useRef(activeId);
  const queuedRef = useRef<QueuedDialogueMessage[]>([]);
  const drainingConversationsRef = useRef<Set<string>>(new Set());
  /**
   * 失败轮次服务端可能已经落库了回复。用户重发后，这条旧回复若被历史同步
   * 带回来，会夹在失败消息和重发消息之间（user1 → ai1 → user2），顺序就乱了。
   * 失败校正时记下它的签名，后续几次历史同步都过滤掉，直到重试完成。
   */
  const suppressedFailedRepliesRef = useRef<Map<string, Set<string>>>(
    new Map(),
  );
  /**
   * 工具执行结果缓存：key 为 tool_call_id，value 为已产出的结果。
   *
   * 用户点「继续执行」时 resumePendingTools 会把中断的工具按原参数再跑一遍。
   * 写文件、桌面点击这类有副作用的动作跑第二遍是有害的，而第一次的结果
   * 其实已经拿到、只是没随续轮请求送上去。这里按 id 记住本轮已执行的结果，
   * resume 时命中缓存直接复用，不再真正执行。
   * 工具轮结束（服务端历史回来）就清掉对应条目，避免跨轮串结果。
   */
  const executedToolResultsRef = useRef<Map<string, ToolResultPayload>>(
    new Map(),
  );
  const sendRef = useRef<
    | ((
        textArg?: string,
        attachments?: ComposerAttachment[],
        skillIds?: number[],
        contextBindings?: HomeContextBinding[],
        options?: {
          editMessageId?: number;
          fromQueue?: boolean;
          deferredWhileAsleep?: boolean;
          skipOptimisticUser?: boolean;
          queueMode?: "insert" | "wait";
        },
      ) => Promise<void>)
    | null
  >(null);
  const activeAgentId = active?.agentId;
  const soulKey = agentSoulKey(activeAgentId, agentName);

  const syncQueuedView = useCallback(() => {
    setQueuedMessages(
      queuedRef.current
        .filter((entry) => entry.conversationId === activeIdRef.current)
        .map((entry) => ({
          id: entry.id,
          text: entry.text,
          createdAt: entry.createdAt,
          attachmentCount: entry.attachments.length,
          reason: entry.reason,
          mode: entry.mode,
        })),
    );
  }, []);

  /** 生成结束/停止后，自动发送当前会话排队中的下一条。 */
  const drainQueue = useCallback((conversationIdArg?: string) => {
    const conversationId = conversationIdArg ?? activeIdRef.current;
    if (!conversationId) return;
    if (
      drainingConversationsRef.current.has(conversationId) ||
      requestRegistryRef.current.has(conversationId)
    ) {
      return;
    }
    // 睡着时谁都不能把队列发出去；等 availability 变 awake 的 effect 再唤醒。
    if (sleepingRef.current) return;
    const index = queuedRef.current.findIndex(
      (entry) => entry.conversationId === conversationId,
    );
    if (index < 0) return;
    const [next] = queuedRef.current.splice(index, 1);
    syncQueuedView();
    if (!next) return;
    drainingConversationsRef.current.add(conversationId);
    window.setTimeout(() => {
      drainingConversationsRef.current.delete(conversationId);
      void sendRef.current?.(
        next.text,
        next.attachments,
        next.skillIds,
        next.contextBindings,
        {
          fromQueue: true,
          deferredWhileAsleep: next.reason === "sleeping",
          skipOptimisticUser: next.insertedMessageId !== undefined,
        },
      );
    }, 0);
  }, [syncQueuedView]);

  useEffect(() => {
    activeIdRef.current = activeId;
    // 新会话在首条消息生成期间还没有 uuid：拿到 uuid 后把队列条目归到该会话，
    // 否则它们会一直挂在空 key 上，既看不到也不会继续发送。
    if (activeId) {
      queuedRef.current = queuedRef.current.map((entry) =>
        entry.conversationId === ""
          ? { ...entry, conversationId: activeId }
          : entry,
      );
    }
    syncQueuedView();
    if (activeId && !requestRegistryRef.current.has(activeId)) {
      drainQueue(activeId);
    }
  }, [activeId, drainQueue, syncQueuedView]);

  // 切会话先清掉上一个会话的生命快照，避免顶栏短暂显示别人的“睡着了/在看书”。
  useEffect(() => {
    setPersonaSnapshot(null);
  }, [activeId]);

  // 虚拟生命状态是活的：heartbeat 会改 availability/energy，不能只在回复完成时更新。
  // 这里轮询轻量 life/activity，顶栏的“睡着了/醒来”能在 30s 内跟上。
  useEffect(() => {
    if (!lifeEnabled || !activeId || !activeAgentId) return;

    let cancelled = false;
    const refreshLifeStatus = async () => {
      try {
        const response = await getLifeActivity({
          agent_id: activeAgentId,
          uuid: activeId,
        });
        const snapshot = response.data?.persona;
        if (!cancelled && snapshot) {
          const scene = response.data?.scene;
          // 整块替换而不是合并：服务端不再返回某个字段时（例如她开始休息、
          // 当前活动被清空），旧值必须跟着消失，否则顶栏会一直挂着上一次的场景。
          setPersonaSnapshot({
            stage:
              typeof snapshot.stage === "string"
                ? snapshot.stage
                : undefined,
            mood:
              typeof snapshot.mood === "string" ? snapshot.mood : undefined,
            availability:
              typeof snapshot.availability === "string"
                ? snapshot.availability
                : undefined,
            scene:
              typeof scene?.label === "string" && scene.label.trim() !== ""
                ? scene.label.trim()
                : undefined,
            sceneNote:
              typeof scene?.note === "string" && scene.note.trim() !== ""
                ? scene.note.trim()
                : undefined,
            sceneText:
              typeof scene?.text === "string" && scene.text.trim() !== ""
                ? scene.text.trim()
                : typeof scene?.note === "string" && scene.note.trim() !== ""
                  ? scene.note.trim()
                  : undefined,
          });
        }
      } catch {
        // 状态刷新失败不影响聊天
      }
    };

    void refreshLifeStatus();
    const timer = window.setInterval(refreshLifeStatus, 30000);
    const handleFocus = () => void refreshLifeStatus();
    window.addEventListener("focus", handleFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
    };
  }, [activeAgentId, activeId, lifeEnabled]);

  // 她醒来后自动把睡着时排队的消息按顺序发出去。
  useEffect(() => {
    if (!lifeEnabled || personaSnapshot?.availability === "asleep") return;
    if (!requestRegistryRef.current.has(activeIdRef.current)) {
      drainQueue(activeIdRef.current);
    }
  }, [lifeEnabled, personaSnapshot?.availability, drainQueue]);

  useEffect(() => {
    const handleProactive = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          id?: number | string;
          content?: string;
          conversationUuid?: string;
          triggerType?: string;
          mood?: string;
          pointsConsumed?: number;
          remainingPoints?: number;
        }>
      ).detail;
      const id = Number(detail?.id);
      const content = String(detail?.content ?? "").trim();
      const conversationId = String(detail?.conversationUuid ?? "").trim();
      if (!Number.isFinite(id) || !content || !conversationId) return;

      if (
        lifeEnabledRef.current &&
        activeIdRef.current === conversationId
      ) {
        setPersonaSnapshot((current) => ({
          ...current,
          mood:
            typeof detail?.mood === "string" && detail.mood.trim()
              ? detail.mood.trim()
              : current?.mood,
          scene: "等你回应",
          sceneNote: "刚刚主动找过你",
          sceneText: "刚刚主动找过你",
        }));
      }
      if (Number.isFinite(Number(detail?.remainingPoints))) {
        const remaining = Number(detail?.remainingPoints);
        const store = useAuthStore.getState();
        const info = store.userInfo;
        if (info && info.points !== remaining) {
          store.setUserInfo({ ...info, points: remaining });
        }
      }

      setConversations((current) =>
        current.map((conversation) => {
          if (
            conversation.id !== conversationId ||
            conversation.messages.some((message) => message.id === id)
          ) {
            return conversation;
          }
          return {
            ...conversation,
            messages: [
              ...conversation.messages,
              {
                id,
                role: "ai",
                agentId: activeAgentId,
                charId: conversation.type === "roleplay" ? conversation.charId : speaking,
                lines: toDialogueReplyLines(content, {
                  trigger_type: detail?.triggerType,
                }),
                timestamp: Date.now(),
                pointsConsumed: Math.max(
                  0,
                  Math.trunc(Number(detail?.pointsConsumed) || 0),
                ),
                remainingPoints: Number.isFinite(Number(detail?.remainingPoints))
                  ? Number(detail?.remainingPoints)
                  : undefined,
              },
            ],
            last: content,
            time: "刚刚",
            unread:
              activeIdRef.current === conversationId && document.hasFocus()
                ? 0
                : Math.max(1, conversation.unread ?? 0),
          };
        }),
      );

      // 主动消息在后台生成时，扣费可能比轮询首包晚一瞬。
      // 首包没拿到积分时再静默回填一次持久化结果，避免长期显示 0。
      if (!(Number(detail?.pointsConsumed) > 0)) {
        window.setTimeout(async () => {
          try {
            const response = await getConversationMessages(conversationId, {
              limit: 20,
            });
            const persisted = response.data?.messages?.find(
              (message) => message.id === id,
            );
            if (!persisted) return;
            setConversations((current) =>
              current.map((conversation) =>
                conversation.id === conversationId
                  ? {
                      ...conversation,
                      messages: conversation.messages.map((message) =>
                        message.id === id
                          ? {
                              ...message,
                              pointsConsumed:
                                Number(persisted.points_consumed) || 0,
                            }
                          : message,
                      ),
                    }
                  : conversation,
              ),
            );
          } catch {
            // 回填失败时保留实时气泡，不额外打扰用户。
          }
        }, 1500);
      }
    };

    window.addEventListener("proactive-message", handleProactive);
    return () => window.removeEventListener("proactive-message", handleProactive);
  }, [activeAgentId, setConversations, speaking]);

  /**
   * 标记/清除「这条发言没送达」。
   *
   * 请求失败时用户消息已经乐观插入（后端也落了库），但界面上没有任何反馈，
   * 用户只能把同一句再发一遍——看起来像「发了三次没人理」。
   * 这里只动最后一条同文用户消息，避免误伤更早的历史。
   */
  const markUserMessageFailed = (
    conversationId: string,
    text: string,
    failed: boolean,
  ) => {
    /*
     * 传进来的通常是「原始出站文本」（可能带 [附件] 标记），而气泡里存的是
     * 剥掉标记后的展示文本。只按原文比较，带附件时永远匹配不到，
     * 清除失败标记就会静默失效——这正是「已经答完却一直显示没送达」的另一条成因。
     * 这里同时接受两种形态，并按「末尾同文消息」定位，避免误伤历史。
     */
    const raw = text.trim()
    if (!conversationId || !raw) return
    const plain = splitAttachmentMarkers(raw).text.trim()
    const targets = plain && plain !== raw ? [raw, plain] : [raw]
    setConversations((current) =>
      current.map((conversation) => {
        if (conversation.id !== conversationId) return conversation
        const messages = [...conversation.messages]
        for (let index = messages.length - 1; index >= 0; index -= 1) {
          const message = messages[index]
          if (message.role !== "user") continue
          if (!targets.includes(message.text.trim())) {
            // 已经越过这轮发言所在的位置，再往前就不是它了。
            break
          }
          // 清除标记时要跳过重试新插入的同文消息，否则会先命中它（本来就
          // 没有 failed）直接退出，真正失败的那条永远留着「没送达」。
          if (failed === false && !message.failed) continue
          messages[index] = { ...message, failed }
          return { ...conversation, messages }
        }
        return conversation
      }),
    )
  }

  /** 本轮开始时间：收尾时用它去问主进程「这段时间里哪些文件被改了」。 */
  const turnStartedAtRef = useRef(0)

  const send = async (
    textArg?: string,
    attachments: ComposerAttachment[] = [],
    skillIds: number[] = [],
    contextBindings: HomeContextBinding[] = [],
    options: {
      editMessageId?: number;
      fromQueue?: boolean;
      /** 排队时角色在睡觉：请求带上标记，醒来后由服务端补发。 */
      deferredWhileAsleep?: boolean;
      /** 从历史选择卡片恢复原工具轮，不新增一条空用户消息。 */
      resumeInteraction?: { tool: ToolRecord; result: InteractionResult };
      /** 刷新打断后继续执行：已经执行好的工具结果，直接作为本轮的 tool_results。 */
      resumeToolResults?: ToolResultPayload[];
      /** 消息已在 busy 选择时插入时间线，续发时不再重复追加。 */
      skipOptimisticUser?: boolean;
      /** 当前请求仍在执行时，用户选择的交付方式。 */
      queueMode?: "insert" | "wait";
    } = {},
  ) => {
    const editMessageId = options.editMessageId;
    const resumingInteraction = options.resumeInteraction;
    const resumingToolRound = Boolean(options.resumeToolResults?.length);
    const resumeRequest = resumingInteraction
      ? buildRequestForTool({
          tool_call_id: resumingInteraction.tool.id,
          name: resumingInteraction.tool.name,
          arguments: resumingInteraction.tool.args,
        })
      : null;
    if (
      resumingInteraction &&
      (!resumeRequest ||
        !isInteractionTool(resumingInteraction.tool.name) ||
        !resumingInteraction.tool.id)
    ) {
      return;
    }
    const initialToolResults: ToolResultPayload[] = resumingInteraction
      ? [
          {
            tool_call_id: resumingInteraction.tool.id,
            name: resumingInteraction.tool.name,
            arguments: resumingInteraction.tool.args || "{}",
            content: serializeInteractionResult(
              resumeRequest!,
              resumingInteraction.result,
            ),
          },
        ]
      : [...(options.resumeToolResults ?? [])];
    /*
     * 工具执行缓存只服务「中断后继续执行」这一个场景：新一轮真正开始时
     * 上一轮的缓存已经没有消费者，整体清空，防止跨回合串进旧结果。
     * 注意位置：resumeToolResults 本身在上面已经拷进 initialToolResults，
     * 清空不影响本次续传。
     */
    executedToolResultsRef.current.clear();
    // 非图片附件已在输入框内上传完成，这里只传文件 ID；图片走 images 字段。
    const attachmentNames = attachments
      .filter((item) => !item.isImage)
      .map((item) => item.name)
      .join("、");
    const fileIds = collectAttachmentFileIds(attachments);
    const localFiles = collectAttachmentLocalFiles(attachments);
    const text = buildOutgoingMessage(textArg ?? "", attachmentNames);
        const videoRequestedThisTurn = isExplicitVideoRequest(text);
    // 正文里的附件标记只发给后端，气泡里用纯文本 + attachments 字段展示，避免重复。
    turnStartedAtRef.current = Date.now();
    const displayText = splitAttachmentMarkers(text).text;
    if (!text && attachments.length === 0 && initialToolResults.length === 0) {
      return;
    }

    if (!getClientToken()) {
      message.warning("请先登录后再发送消息");
      return;
    }

    const enqueueForLater = (
      reason: "generating" | "sleeping",
      mode: "insert" | "wait" = "wait",
      insertedMessageId?: number,
    ) => {
      const conversationKey = activeIdRef.current;
      const pendingText = (textArg ?? "").trim();
      // 去重：同一会话、同一句话已经在队列里就不再重复入队。
      // 否则每轮结束 drainQueue 都会把同一句再发一次，模型看到「用户又说了一遍」，
      // 于是重新执行同一批工具（典型表现：一直重复生成图片）。
      if (
        pendingText !== "" &&
        attachments.length === 0 &&
        queuedRef.current.some(
          (entry) =>
            entry.conversationId === conversationKey &&
            entry.text.trim() === pendingText,
        )
      ) {
        return;
      }
      const entry: QueuedDialogueMessage = {
        id: `queued-${Date.now()}-${queuedRef.current.length}`,
        conversationId: conversationKey,
        text: textArg ?? "",
        attachments,
        skillIds,
        contextBindings,
        createdAt: Date.now(),
        reason,
        mode,
        insertedMessageId,
      };
      queuedRef.current = [...queuedRef.current, entry];
      syncQueuedView();
    };

    /**
     * 当前轮仍在执行时，用户提交的新消息不能与工具循环并发发给模型。
     * insert 只把消息先放进当前对话，等本轮结束后再续发；wait 只留在队列。
     * 两条路径都遵守同一会话单请求屏障。
     */
    const queueWhileBusy = (
      mode: "insert" | "wait",
      textArg: string,
      queuedAttachments: ComposerAttachment[] = [],
      queuedSkillIds: number[] = [],
      queuedBindings: HomeContextBinding[] = [],
    ): boolean => {
      const requestedConversationId = activeIdRef.current;
      const requestKey =
        requestedConversationId || PENDING_CONVERSATION_KEY;
      if (!requestRegistryRef.current.has(requestKey)) return false;

      let insertedMessageId: number | undefined;
      if (mode === "insert") {
        const attachmentNames = queuedAttachments
          .filter((item) => !item.isImage)
          .map((item) => item.name)
          .join("、");
        const outgoingText = buildOutgoingMessage(textArg, attachmentNames);
        const displayText = splitAttachmentMarkers(outgoingText).text;
        if (!displayText && queuedAttachments.length === 0) return false;

        insertedMessageId = createOptimisticMessageId();
        const timestamp = Date.now();
        setConversations((current) =>
          current.map((conversation) =>
            conversation.id === requestedConversationId
              ? {
                  ...conversation,
                  messages: [
                    ...conversation.messages,
                    {
                      id: insertedMessageId!,
                      key: `local-user-${insertedMessageId}`,
                      role: "user",
                      text: displayText,
                      timestamp,
                      attachments: queuedAttachments.length
                        ? queuedAttachments.map((item) => ({
                            name: item.name,
                            url: item.previewUrl,
                            isImage: item.isImage,
                          }))
                        : undefined,
                    },
                  ],
                  last:
                    displayText ||
                    (queuedAttachments.some((item) => item.isImage)
                      ? "[图片]"
                      : "[附件]"),
                  time: "刚刚",
                }
              : conversation,
          ),
        );
        setFollowSignal((value) => value + 1);
      }

      enqueueForLater("generating", mode, insertedMessageId);
      return true;
    };

    // 睡着不再拦消息：用户发一句话就是把她叫醒，服务端会把状态改成 awake，
    // 并在上下文里告诉她「刚才睡着、是被这条消息叫醒的」。
    // 原来这里靠 availability 变回 awake 才放行，心跳一停就永远发不出去。
    if (sleepingRef.current) {
      // 顶栏立刻跟上「被叫醒」，不必等 30s 轮询；服务端下一轮快照会纠正。
      setPersonaSnapshot((current) => ({ ...current, availability: "awake" }));
    }

    const requestedConversationId = activeIdRef.current;
    const initialRequestKey =
      requestedConversationId || PENDING_CONVERSATION_KEY;
    if (requestRegistryRef.current.has(initialRequestKey)) {
      if (resumingInteraction) {
        message.warning("当前回复还在生成，请完成后再选择");
        return;
      }
      // 编辑请求与队列自身的续发不能被再次排队。
      if (options.editMessageId || options.fromQueue) return;
      if (options.queueMode) {
        queueWhileBusy(
          options.queueMode,
          textArg ?? "",
          attachments,
          skillIds,
          contextBindings,
        );
        return;
      }
      // 未经过 busy 选择器的调用仍按“排队等待”处理；消息不会与当前轮并发。
      enqueueForLater("generating");
      return;
    }
    const acquiredController =
      requestRegistryRef.current.acquire(initialRequestKey);
    if (!acquiredController) return;
    const abortController = acquiredController;
    let requestKey = initialRequestKey;
    const releaseRequest = () => {
      requestRegistryRef.current.release(requestKey, abortController);
    };
    const clientTurnStartedAt = performance.now();
    const reportClientTiming = (
      stage: string,
      details: Record<string, unknown> = {},
    ) => {
      window.ipcRenderer?.send?.('client-chat-timing', {
        stage,
        ms: Math.round(performance.now() - clientTurnStartedAt),
        conversationKey: requestKey,
        ...details,
      })
    }
    let firstContentReported = false
    const reportFirstContent = (round: number) => {
      if (firstContentReported) return
      firstContentReported = true
      reportClientTiming('first_content', { round })
    }

    const obviousFastChat =
      !resumingInteraction && isObviousFastChat(text);
    const lifeEnabledNow = lifeEnabledRef.current;

    const identityPromise =
      lifeEnabledNow && !obviousFastChat && !resumingInteraction
        ? loadIdentityContext().catch(() => "")
        : Promise.resolve("");
    const soulPromise = agentName
      ? loadAgentMemory(soulKey).catch(() => null)
      : Promise.resolve(null);
    const cameraPromise =
      getCameraSessionSnapshot().status === "active"
        ? captureCameraSessionFrame().catch(() => null)
        : Promise.resolve(null);
    const conversationPromise = activeId
      ? Promise.resolve({ id: activeId, error: null as Error | null })
      : ensurePendingConversation()
          .then((id) => ({
            id: id || "",
            error: null as Error | null,
          }))
          .catch((error: unknown) => ({
            id: "",
            error:
              error instanceof Error ? error : new Error("创建会话失败"),
          }));

    let images: string[] = [];
    try {
      if (attachments.some((item) => item.isImage)) {
        images = await resolveAttachmentImages(attachments);
      }
    } catch (error) {
      releaseRequest();
      message.error(
        error instanceof Error ? error.message : "图片附件处理失败",
      );
      return;
    }
    reportClientTiming('images_ready', { imageCount: images.length })

    /*
     * 附图用途：素材库挑出来的图自带维度；直接粘贴的记成 other，交给出图
     * 工具按画面特征判断（线稿=姿势、白底单品=服装）。不带维度的话，
     * 姿势图和服装图都会被当成「服装参考」，模型只能照着文字编动作。
     */
    const imageRefs: Array<{ type: string; image: string }> = []
    for (const item of attachments) {
      if (imageRefs.length >= 4) break;
      if (!item.isImage) continue;
      const dataUrl = item.dataUrl;
      if (!dataUrl) continue;
      imageRefs.push({ type: item.wardrobeType || "other", image: dataUrl });
    }

    const [cameraFrame, soul, preparedConversation] = await Promise.all([
      cameraPromise,
      soulPromise,
      conversationPromise,
      waitForCapabilities(),
    ]);
    const conversationKeyframe =
      cameraFrame?.changed ? cameraFrame.imageDataUrl : undefined;
    const clientSoul =
      soul?.content
        ?.replace(/<!--[\s\S]*?-->/g, "")
        .trim() || "";
    reportClientTiming('soul_ready', { soulChars: clientSoul.length })

    let conversationId = preparedConversation.id;
    const startActiveId = activeId;
    const storyMode = active?.type === "story";
    if (resumingInteraction && !conversationId) {
      releaseRequest();
      message.warning("找不到这条交互所属的会话");
      return;
    }
    if (!conversationId && preparedConversation.error) {
      releaseRequest();
      message.error(preparedConversation.error.message);
      return;
    }
    if (!conversationId) {
      releaseRequest();
      message.warning("请先选择会话或从角色广场进入对话");
      return;
    }
    reportClientTiming('conversation_ready', { hasConversation: Boolean(conversationId) })
    if (requestKey !== conversationId) {
      requestRegistryRef.current.move(
        requestKey,
        conversationId,
        abortController,
      );
      requestKey = conversationId;
    }
    markSending(conversationId);

    /**
     * 后面的 SSE 事件都只更新本 conversationId 的过程状态。两个对话并行
     * 时，各自的思考、工具和阶段不会互相覆盖。
     */
    const patchThinking = (
      updater: (
        current: ConversationThinkingState,
      ) => ConversationThinkingState,
    ) => updateConversationThinking(conversationId, updater);
    const setThinking = (character: DialogueCharacterId | null) => {
      patchThinking((current) => ({ ...current, character }));
    };
    const setThinkingReasoning = (reasoning: string) => {
      patchThinking((current) => ({ ...current, reasoning }));
    };
    const setThinkingTools = (tools: ToolRecord[]) => {
      patchThinking((current) => ({ ...current, tools }));
    };
    const setThinkingStages = (
      stages: SetStateAction<ProcessStage[]>,
    ) => {
      patchThinking((current) => ({
        ...current,
        stages: resolveStateAction(stages, current.stages),
      }));
    };
    const setThinkingStartedAt = (startedAt: number | null) => {
      patchThinking((current) => ({ ...current, startedAt }));
    };

    // 本轮带图就更新缓存；没带图时沿用该会话最近一次用户图，
    // 这样「这和我发你的衣服不像」这种追问也能把原图交给生成工具。
    if (images.length > 0) {
      rememberConversationImages(conversationId, images, imageRefs);
    }
    const cachedUserImages =
      images.length > 0 ? [] : getLastUserImages(conversationId);
    const cachedUserImageRefs =
      images.length > 0 ? [] : getLastUserImageRefs(conversationId);
    // 缓存是进程内的，刷新页面就没了；但历史消息里还留着用户之前发的图。
    // 出图工具在 use_user_image 时必须有参考图，否则只能回一句「重发一遍」，
    // 所以缓存空时从最近一条带图的用户消息里把图捞回来。
    const recoveredUserImages =
      images.length === 0 && cachedUserImages.length === 0
        ? await recoverRecentUserImages(active?.messages)
        : [];
    const userImagesForTools =
      images.length > 0
        ? images
        : cachedUserImages.length > 0
          ? cachedUserImages
          : recoveredUserImages;
    // 带用途的那一份：本轮没图时同样回落到上一次的附图（含各自的维度）；
    // 从历史捞回来的图用途未知，交给 classifyReferenceImage 现判。
    const userImageRefsForTools =
      images.length > 0
        ? imageRefs
        : cachedUserImageRefs.length > 0
          ? cachedUserImageRefs
          : recoveredUserImages.map((image) => ({ type: "other", image }));

    // 策略层只做判断：本轮是不是图片请求、该用哪套取景/模板。
    // 判 null 时下面不会给 Agent 下发 generate_selfie。
    // 「要4:3」「再试试」「不是这张」这类追问不含图片关键词，
    // 但上一轮刚出过图；继承上一轮的取景/尺寸，不能把图片工具掐掉。
    const lastImageContext = (() => {
      const messages = active?.messages ?? [];
      let lastUserIndex = -1;
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        if (messages[index].role === "user") {
          lastUserIndex = index;
          break;
        }
      }
      // 只认最后一次用户消息之后的回复，旧图片不能污染后续无关追问。
      const currentTurn = messages.slice(lastUserIndex + 1);
      for (let index = currentTurn.length - 1; index >= 0; index -= 1) {
        const item = currentTurn[index];
        if (item.role !== "ai") continue;
        const tool = (item.tools ?? []).find(
          (entry) =>
            entry.name === "generate_selfie" ||
            entry.name === "generate_image",
        );
        if (tool) {
          let framing = "";
          let size = "";
          try {
            const parsed = JSON.parse(tool.args || "{}") as Record<
              string,
              unknown
            >;
            framing = String(parsed.framing ?? "");
            size = String(parsed.size ?? "");
          } catch {
            // 旧记录参数不可解析时按半身处理。
          }
          return {
            // 自拍也是可编辑的底图：多轮修改要带上「上一轮是自拍」这个信息
            intent:
              tool.name === "generate_image"
                ? ("image" as const)
                : ("selfie" as const),
            framing: framing || "upper_body",
            size,
          };
        }
        if (item.imageUrl) {
          return {
            intent: "selfie" as const,
            framing: "upper_body",
            size: "",
          };
        }
      }
      return null;
    })();
    const hasUserImage = userImagesForTools.length > 0;
    const baseImageStrategy = resolveImageStrategy(text, hasUserImage);
    const imageStrategy =
      baseImageStrategy ??
      (lastImageContext
        ? // 上一轮出过图时先看是不是「单点修改」，再看是不是比例/重试类追问
          resolveImageEdit(
            text,
            lastImageContext.intent,
            hasUserImage,
          ) ??
          resolveImageFollowUp(
            text,
            lastImageContext.intent,
            lastImageContext.framing,
            lastImageContext.size,
            hasUserImage,
          )
        : null);
    // 决策模型的 image_intent 随 start 事件回来时校正本地策略；即使本地
    // 规则没识别出通用图片请求，也可以按模型判断启用 generate_image。
    let effectiveImageStrategy = imageStrategy;

    // ID 必须在 state updater 外生成。React StrictMode 会重复执行 updater，
    // 在 updater 内生成会让同一条乐观消息拿到不稳定/重复的负数 ID。
    if (!resumingInteraction && !resumingToolRound && !options.skipOptimisticUser) {
      const optimisticId = createOptimisticMessageId();
      const optimisticTimestamp = Date.now();
      setConversations((current) =>
        current.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          if (editMessageId) {
            // 编辑：替换目标用户消息，并丢弃它之后的所有回复（后端同样会删除）。
            const index = conversation.messages.findIndex(
              (item) => item.id === editMessageId && item.role === "user",
            );
            if (index < 0) return conversation;
            const messages = conversation.messages.slice(0, index + 1);
            const target = messages[index];
            if (target.role === "user") {
              messages[index] = {
                ...target,
                text: displayText,
                timestamp: Date.now(),
              };
            }
            return {
              ...conversation,
              messages,
              last: displayText || conversation.last,
              time: "刚刚",
            };
          }
          return {
            ...conversation,
            messages: [
              ...conversation.messages,
              {
                id: optimisticId,
                key: `local-user-${optimisticId}`,
                role: "user",
                text: displayText,
                timestamp: optimisticTimestamp,
                attachments: attachments.length
                  ? attachments.map((item) => ({
                      name: item.name,
                      url: item.previewUrl,
                      isImage: item.isImage,
                    }))
                  : undefined,
              },
            ],
            last:
              displayText ||
              (attachments.some((item) => item.isImage) ? "[图片]" : "[附件]"),
            time: "刚刚",
          };
        }),
      );
    }
    // 页面等待秒表和最终气泡耗时共用这个起点；放在这里是为了覆盖用户
    // 已经看到「思考中」的全部时间，不能等到能力路由/上下文准备好再起算。
    const turnStartedAt = Date.now();
    setFollowSignal((value) => value + 1);
    setThinking(speaking);
    setThinkingReasoning("");
    setThinkingTools([]);
    setThinkingStages(createPreviewStages());
    setThinkingStartedAt(turnStartedAt);

    const conversationMessageBaseId = Date.now() + 1;
    let streamingMessageId = conversationMessageBaseId;
    const stopConversationStreaming = () => {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: endDialogueStreaming(conversation.messages),
              }
            : conversation,
        ),
      );
    };
    /**
     * 本轮是否已经渲染过剧情结构性内容（旁白 / 对白 / 整段 story_*）。
     * 剧情模式下后端若只回了普通 chunk（典型是风控拦截分支），
     * 这个标记保持 false，收尾时据此把纯文本降级落成普通气泡。
     */
    let storyContentRendered = false;
    const replaceStoryMessages = (
      idBase: number,
      narration: string,
      dialogue: unknown,
      streaming = false,
      memoryUsed = 0,
    ) => {
      const storyMessages = buildStoryMessages(
        idBase,
        narration,
        dialogue,
        streaming,
        memoryUsed,
      ).map((message) => ({ ...message, timestamp: Date.now() }));
      if (storyMessages.length === 0) return false;

      const lastId = idBase + 1000;
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                messages: [
                  ...conversation.messages.filter(
                    (item) => item.id < idBase || item.id >= lastId,
                  ),
                  ...storyMessages,
                ],
                last:
                  dialogueMessageText(
                    storyMessages[storyMessages.length - 1],
                  ) ||
                  narration ||
                  conversation.last,
              }
            : conversation,
        ),
      );
      storyContentRendered = true;
      return true;
    };

    const applyMemoryUsage = (memoryUsed: number) => {
      if (memoryUsed <= 0) return;
      const roundEnd = streamingMessageId + 1000;
      setConversations((current) =>
        current.map((conversation) => {
          if (conversation.id !== conversationId) return conversation;
          const messages = [...conversation.messages];
          for (let index = messages.length - 1; index >= 0; index -= 1) {
            const item = messages[index];
            if (
              item.id >= streamingMessageId &&
              item.id < roundEnd &&
              (item.role === "ai" || item.role === "narration")
            ) {
              messages[index] = { ...item, memoryUsed };
              break;
            }
          }
          return { ...conversation, messages };
        }),
      );
    };

    /*
     * 这次用户发言是否已经被服务端接住过（任意一轮收到 start 帧）。
     *
     * 放在 IIFE 外面：失败时 catch 里要用它决定「标没送达」还是「只提示错误」。
     * 一次 start 都没收到，说明请求根本没被受理，标没送达让用户重发是对的；
     * 已经收到 start 却中途断了（空闲超时、连接被掐、上游报错），消息其实
     * 早就送到了，再让用户点「没送达，重试」只会把同一句重复发一遍。
     */
    let serverAccepted = false;
    let finishInterruptedRound: (() => void) | undefined;

    void (async () => {
      try {
        const currentDesktopTask = getActiveDesktopTask(conversationId);
        const desktopStopRequest = isDesktopStopRequest(text);
        const recentDesktopOperation = (active?.messages ?? [])
          .slice(-16)
          .some(
            (item) =>
              (item.role === "user" &&
                isDesktopExecutionRequest(item.text)) ||
              (item.role === "ai" &&
                Boolean(
                  item.tools?.some((tool) =>
                    isComputerControlTool(tool.name),
                  ),
                )),
          );
        if (desktopStopRequest) {
          desktopTasksRef.current.delete(conversationId);
          void window.desktopControl?.stop().catch(() => undefined);
        } else if (currentDesktopTask) {
          desktopTasksRef.current.set(conversationId, {
            ...currentDesktopTask,
            goal: isDesktopExecutionRequest(text)
              ? text
              : currentDesktopTask.goal,
            updatedAt: Date.now(),
            successfulActions: currentDesktopTask.successfulActions,
          });
        } else if (
          isDesktopExecutionRequest(text) ||
          (recentDesktopOperation &&
            (isDesktopContinuation(text) || isDesktopFollowUpQuestion(text)))
        ) {
          const now = Date.now();
          desktopTasksRef.current.set(conversationId, {
            goal: text,
            startedAt: now,
            updatedAt: now,
            successfulActions: 0,
          });
        }
        persistDesktopTasks(desktopTasksRef.current);
        // 执行优先模式：客户端只扩大“本机允许执行”的工具范围，
        // 不再由任何前置路由替主模型决定本轮该看见哪些能力。
        // 执行优先只认用户开关，虚拟生命/电脑感知不再无条件升级。
        const executionFirst = isExecutionFirstMode(conversationId);
        /*
         * 本地注册表只提供“候选目录”，不替模型决定本轮用哪个 Skill 或插件。
         * 结构化名称/描述随聊天请求交给主模型，由它在同一个 Agent Loop 中加载。
         */
        const localSkillCatalogForTurn = storyMode
          ? {}
          : await buildSkillCatalogForRound();
        // 工作区地图：静态职责清单 + 实际顶层概览，首轮采一次，后续续轮复用。
        const workspaceMapForTurn = storyMode ? undefined : await collectWorkspaceMap();
          if (activeAgentId && capabilitiesRef.current?.loaded !== false) {
            capabilitiesRef.current = { ...capabilitiesRef.current, loaded: true };
            // capabilitiesRef 的 loaded 由父组件设置；这里不改值，只等待它的 Promise。
          }
          const requestTools = storyMode
          ? []
          : getDialogueToolDefs(activeAgentId, conversationId, {
              executionFirst,
              ...toolOptionFlags(),
            });
        reportClientTiming('agent_toolset', {
          routeMs: 0,
          toolCount: requestTools.length,
        });
        /** 工具循环里可能要补进「刚造出来的工具」，因此必须是可变的 */
        let toolsForRequest = requestTools;
        // 先按渐进式目录收口成「目录 + 展开器 + 已展开组」，再映射 id：
        // 服务端只认 id，不给它整包 schema。
        if (!storyMode && requestTools.length > 0) {
          toolsForRequest = appendLoadedCapabilityTools(
            composeProgressiveToolset([], 0, requestTools), initialToolResults,
          );
        }
        // 聊天只传 tool_ids：把裁剪后的工具定义映射成 id 列表。
        // 没有登记 id 的工具回退带完整 schema，链路永远可用。
        // 注意：映射在每轮请求前重新做（见 roundToolIdsPayload），
        // 因为动态注册表有 TTL，工具集也会随轮次变化。
        let toolResults: ToolResultPayload[] = [...initialToolResults];
        let toolRoundReasoning = "";
        let forceFinal = false;
        /**
         * 本回合是否属于「任务」执行模式（后端 start 事件回传）。
         *
         * 任务轮里模型最容易犯的毛病不是乱调工具，而是只写一句过程旁白
         * —「我先翻一下目录」「行，我接着看说明文件」— 却漏掉真正的
         * tool_call。这时前端如果按「没有工具调用 = 说完了」直接收尾，
         * 用户看到的就是任务干到一半突然没下文。所以要用这个标记区分：
         * 任务轮把旁白推回去让它动手，闲聊轮照常结束。
         */
        /**
         * 收尾闭环交付的台词。
         *
         * 模型调用 finish_turn 时，正文在工具参数里，不在流式 chunk 里。
         * 这里接住它，等这一轮收尾时作为最终答复上屏——这样「干完活说什么」
         * 是一个结构化动作，而不是「再续一段消息」的副产物。
         */
        let finishSpeech = "";
        let executionMode = "";
        /** 任务轮里「只说话没动手」的续跑次数，避免模型反复空转时无限循环 */
        let nudgeRound = 0;
        // 执行优先模式允许更多次「只说不做」推动，但上限要克制：
        // 推太多会把已经给出的阶段性表述反复打回，用户看到的是被催着往下走。
        const MAX_NUDGE_ROUNDS = executionFirst ? 3 : 2;
        /**
         * 已经动过手、但这一轮明显在放弃或转闲聊时的续推次数。
         *
         * 之前只推「一次工具都没调」的情况：模型调一次搜索没找到，就写
         * 「不刷了，全是猫和跳舞的」然后转去问「你忙不忙，陪我说两句」，
         * 因为已经用过工具，落了 finalReplyText 直接收尾。执行优先下这种
         * 中途放弃同样要推回去，但次数要小，避免反复烧积分。
         */
        let postToolNudgeRound = 0;
        const MAX_POST_TOOL_NUDGES = 2;
        /**
         * 「我做不了」这类认输一共只推一次。
         *
         * 实测：用户问「能不能查到 Hermes 怎么查的」，模型答「查不到，它没公开」——
         * 这是一个完整回答，却因为句子里有「查不到」被判成推脱，被连着推了 8 次，
         * 同一段话改着标点上了 9 条屏、扣了 9 次积分。认输推一次还不改口，就是真做不了。
         */
        let cannotAccessNudgeRound = 0;
        const MAX_CANNOT_ACCESS_NUDGES = 1;
        let videoNudgeRound = 0;
        const MAX_VIDEO_NUDGES = 1;
        const looksLikeAbandoningTask = (value: string): boolean => {
          const text = value.trim();
          if (!text) return false;
          if (
            /不(?:刷|找|翻|弄|干|看了)|先停|不灵|没用|找不到|跟这个.{0,6}不搭/.test(
              text,
            )
          ) {
            return true
          }
          // 执行任务中途把话题拐到闲聊，是最典型的偏题信号。
          return /陪我说|陪我聊|忙不忙|有点闷|说两句/.test(text)
        };
        /**
         * 任务轮里「一次都没动手就先认输」的回复。
         *
         * 「这个我还真看不到」「我手上没有能看积分的工具」「只有客户端那边才知道」
         * 这类话意味着它一行都没查就开始推脱。looksLikeProcessNarration 认的是
         * 「我这就去」的假动作，这里认的是「我做不了」的提前认输——两种都该推回去
         * 让它真的调一次工具，而不是把推脱的话当最终答复交给用户。
         *
         * 只在本轮一个工具都没调过时才成立：真查过再报查不到，是正常结果。
         */
        const claimsCannotAccess = (value: string): boolean => {
          const text = value.trim();
          if (!text) return false;
          /*
           * 直接说「我查不了」不能因为补了两句解释就当成完成答复。
           *
           * 实测「查一下我的 IP」被答成「我查不了你的 IP。要是我这边能看到……」，
           * 两句话都像完整回答，于是没有推模型调用 terminal_exec；下一轮它反而
           * 编造了已经执行命令的结果。真正的完整解释仍用原因词排除；即使误判，
           * 下面也只允许推动一次，不会再把同一段话连续上屏、重复扣积分。
           */
          if (/因为|原因|一是|二是|具体|解释|文档|公开|我这边用的是|接口是/.test(text)) {
            return false;
          }
          return /看不到|看不见|瞧不见|拿不到|取不到|查不了|查不到|没有[^。，！？!?\n]{0,12}工具|没有权限|没法查|没法看|无法查询|无法访问|无法操作|我这边(?:没有|碰不到|看不到)|只有客户端|你自己去|你得自己去/.test(
            text,
          );
        };
        /*
         * 只负责协调、询问、收尾的元工具：它们本身推进不了任何实际任务。
         * 本轮工具集里如果只剩这些，说明模型手里没有能干活的手——再推它
         * 「直接动手」也只会把同一句话再说一遍，白白重复上屏、重复扣积分。
         */
        const NON_EXECUTABLE_TOOL_NAMES = new Set([
          'select_capability',
          'list_capabilities',
          'load_capability',
          'load_skill',
          'ask_user_choice',
          'request_user_approval',
          'send_progress_message',
          'finish_turn',
        ]);
        const toolDefinitionName = (tool: unknown): string => {
          const fn = (tool as { function?: { name?: unknown } } | null)
            ?.function;
          return typeof fn?.name === "string" ? fn.name : "";
        };
        /** 本轮是否有真正能动手的工具（不含元工具/交互工具）。 */
        const hasExecutableTool = (tools: unknown[]): boolean =>
          tools.some((tool) => {
            const name = toolDefinitionName(tool);
            return name !== "" && !NON_EXECUTABLE_TOOL_NAMES.has(name);
          });
        /*
         * 是不是「过程旁白」而不是「完整答复」。
         *
         * 只有旁白才值得推回去动手，例如「行，我接着看说明文件」。
         * 一旦模型已经给出成段结论、建议或反问，这一轮就是说完了；
         * 再推只会让它把同一段话换个标点再说一遍——实测出现过同一句
         * 回复连着上屏三遍、每遍都重新扣积分。
         */
        const looksLikeProcessNarration = (value: string): boolean => {
          const text = value.trim();
          if (!text || text.length > 60) return false;
          // 多句成段、以反问收尾，都说明这是完整答复而不是开场旁白。
          if ((text.match(/[。！？!?]/g) ?? []).length >= 2) return false;
          if (/[？?]$/.test(text)) return false;
          // 结论/建议/情绪收尾的口吻：出现这些词就不再当旁白推回去。
          if (
            /总之|结论|综上|建议你|你可以|目前|暂时|只能|如果|随时|其实|说实话|确实|不过/.test(
              text,
            )
          ) {
            return false;
          }
          return /我先|我去|我来|我看看|我看下|我查|我翻|我读|我打开|我试|我弄|让我|稍等|马上|这就|正在|开始|接着|继续|先看|先查|先读|先翻/.test(
            text,
          );
        };
        /** 下一次请求是否要带推动标记（发出后立即消费掉） */
        let nudgePending = false;
        /**
         * 下一次推动请求要带的结构化触发原因（发出后立即消费掉）。
         *
         * 只描述「为什么推」，不改变任何推动逻辑：原有的上限、去重和收尾行为
         * 全部照旧。服务端落进 agent_task_events 供统计与排查。
         */
        let supervisionPending: SupervisionEvent | null = null;
        /** 最近一句只说不做的旁白：推动无效时作为兜底正文，避免空气泡 */
        let lastNarration = "";
        /** 和上一次被推回去的旁白是不是同一句（模型卡住复读的判据）。 */
        const isSameNarration = (value: string): boolean => {
          if (lastNarration === "") return false;
          /**
           * 只比「完全一样」挡不住复读：模型每次改两个词、换个动作描写，
           * 就会绕过去。这里去掉括号动作和标点后按二元组重合率比一遍，
           * 语义几乎相同的段落也当成同一句，直接收尾。
           */
          const core = (s: string) =>
            s
              .replace(/（[^）]*）/g, "")
              .replace(/\([^)]*\)/g, "")
              .replace(/[\s，。！？、；：“”"'‘’（）《》【】…—,.!?;:]/g, "");
          const a = core(lastNarration);
          const b = core(value);
          if (a === b) return true;
          if (!a || !b) return false;
          if (a.includes(b) || b.includes(a)) return true;
          const bigrams = (s: string) => {
            const set = new Set<string>();
            for (let i = 0; i < s.length - 1; i += 1) set.add(s.slice(i, i + 2));
            return set;
          };
          const ga = bigrams(a);
          const gb = bigrams(b);
          if (ga.size === 0 || gb.size === 0) return false;
          let shared = 0;
          ga.forEach((gram) => {
            if (gb.has(gram)) shared += 1;
          });
          return shared / Math.min(ga.size, gb.size) >= 0.6;
        };
        // 经验沉淀的信号累计（跨工具轮）：本轮跑了多少次工具续轮、用到哪些工具
        let usedToolRounds = 0;
        const usedToolNames = new Set<string>();
        // 摄像头等客户端工具产生的图片，在下一次模型请求中作为多模态输入发送。
        const pendingCameraImages: string[] = [];
        // 电脑感知每次用户回合最多截一张；即使模型重复请求，也不再读取屏幕。
        let desktopPeekUsed = false;
        /*
         * 同一轮里连续出现完全相同的工具调用并失败时，再调一次结果不会变。
         * 只拦「紧挨着的上一次调用」而不是整轮所有失败：模型可能在中间用
         * 写文件/建目录改变了状态，之后重新读同一个路径是合理的。
         */
        let lastToolCallSignature = "";
        let lastToolCallFailed = false;
        let lastToolCallFailure = "";

        let finalReplyText = "";
        // 本轮自拍工具成功出图后记下 markdown：模型偶尔会忘记把它写进正文，
        // 收尾时兜底补上，保证「让我看效果」一定能看到图。
        let generatedSelfie: { markdown: string; fileName: string } | null = null;
        /**
         * 成品图 markdown / 图片地址 / 它归属的那条气泡。
         *
         * 出图后不能等到整个回合结束才补：中间的续轮里图片占位已经消失、正文
         * 又还没到，界面就退回「思考中」，看起来像白等一场，甚至像在重复生成。
         * 这里在工具结果落库的那次提交里就把它并进气泡，图片立刻顶替占位槽。
         *
         * 归属必须记下来，不能「消费一次」：同一轮收尾还有一次提交，那次只带
         * 本轮的模型文本，一次性变量已经被清空，图片就被覆盖掉，只剩占位上
         * 再闪一次、图片最后才到。按气泡 id 认领之后，这条气泡的每次提交都
         * 会重新贴上图片，收尾提交和续轮都抹不掉它。
         */
        let generatedImageMarkdown = "";
        let generatedImageUrl = "";
        let generatedImageMessageId: number | null = null;
        /**
         * 成品视频和它归属的气泡。
         *
         * 视频地址在 generate_video 的工具结果里就有，不用等回合收尾 done 里
         * 那一份：那段等待里视频占位已经淡出、正文又还没到，界面会退回「思考中」，
         * 视频要等最后一轮 done 才出现，看着就是「占位删掉、又出一次占位、最后才出视频」。
         * 和图片一样按气泡 id 认领，出完视频就把播放器顶到占位的位置上。
         */
        let generatedVideoSettled: DialogueVideo | undefined;
        let generatedVideoMessageId: number | null = null;
        // 同一用户回合内是否已经成功出过图。出图后的续轮里模型容易因为
        // 「本轮图片策略」仍在提示词里、或被回注的成品图触发，反复再调一次
        // generate_selfie，表现为「一直在生成图片」。这里做一次性闸门。
        let imageGeneratedThisTurn = false;
        let videoGeneratedThisTurn = false;
        /**
         * 工具轮安全阀：多步任务（联网研究 / 桌面控制 / 改代码）需要较多轮次，
         * 但任何情况都不该无限循环。
         *
         * 原值 24 在真实任务里远远不够：读四五个文件、翻两层目录、跑几轮
         * 命令就能把 24 轮正好耗尽，然后被强制收尾——用户看到的就是
         * 「干到一半自己停了」，和 Codex / Hermes 那种持续推进差很远。
         * 这里放宽到 200 轮，真正的刹车交给三处：同一调用重复失败拦截、
         * 单轮结果预算压缩、以及下面的收尾轮。到收尾轮仍然会老老实实
         * 给用户一段交代，不会静默中断。
         */
        const MAX_TOOL_ROUNDS = 200;
        // 身份、SOUL、摄像头和会话准备在收件阶段已并行启动，
        // 这里只汇集结果，避免首包前串行叠加多个本地 I/O。
        // 本地记忆上下文不再随聊天上传（服务端长期记忆已覆盖召回，
        // 模型需要时走 read_local_memory 工具按需读取本地笔记）。
        const identityContext = await identityPromise;
        reportClientTiming('context_ready', {
          fastChat: obviousFastChat,
          identityChars: identityContext.length,
        })
        // 工具轮有明确上限：多步任务可以连续推进，但超过 MAX_TOOL_ROUNDS
        // 必须收尾，避免模型反复调同一个工具把一轮对话拖成无限生成。
        /*
         * 工具轮的实时积分要跨请求累加：一轮对话可能包含「决策 → 搜索 → 回复」
         * 三次模型调用，每次 start 都会重新下发计费参数，若每轮从零算，
         * 气泡上的数字会在工具轮之间往回跳。
         */
        let livePointsCarry = 0;
        /*
         * 起点已在显示「思考中」时取过，这里不能重新取 Date.now()；
         * 否则等待阶段已经显示的秒数会在最终气泡里少一截。
         */
        let turnElapsedMs = 0;
        /*
         * 整个用户回合累计的工具调用。
         *
         * 消息里的 tools 按轮次保存，供历史回放；等待区要的是「这一轮从
         * 第一步到最后一步都做了什么」，所以这里单独按回合累积，工具从
         * 发起到完成只更新同一条记录，不在每轮请求开始时清空。
         */
        const turnThinkingTools: ToolRecord[] = [];
        const rememberTurnTool = (record: ToolRecord) => {
          const index = turnThinkingTools.findIndex(
            (tool) =>
              (record.id && tool.id === record.id) ||
              (!record.id &&
                tool.name === record.name &&
                tool.args === record.args),
          );
          if (index >= 0) {
            turnThinkingTools[index] = { ...record };
          } else {
            turnThinkingTools.push({ ...record });
          }
          setThinkingTools([...turnThinkingTools]);
        };
        const patchTurnTool = (toolId: string, patch: Partial<ToolRecord>) => {
          const index = turnThinkingTools.findIndex(
            (tool) => tool.id === toolId,
          );
          if (index < 0) return;
          turnThinkingTools[index] = {
            ...turnThinkingTools[index],
            ...patch,
          };
          setThinkingTools([...turnThinkingTools]);
        };
        for (let round = 0; ; round += 1) {
          if (round >= MAX_TOOL_ROUNDS) forceFinal = true;
          // 上一轮里模型可能刚造了一个工具。注册表已刷新，这里把新工具补进
          // 本轮请求，否则模型看得到结果、却看不到对应的 schema，只能凭记忆
          // 手写参数去调，失败率很高。
          // 渐进式能力目录与自建工具补进由单聊/群聊共用模块统一处理。
          toolsForRequest = buildAgentRoundTools(
            toolsForRequest,
            requestTools,
            round,
          );
          // 每次请求使用独立气泡，保留工具轮次里的文字、思考和工具状态，
          // 不能复用并清空上一条消息，否则中间内容会全部消失。
          streamingMessageId = conversationMessageBaseId + round * 1000;
          const roundTimestamp = Date.now();

          let assistantText = "";
          let assistantReasoning = "";
          let visibleAssistantText = "";
          let chargedPoints = 0;
          let pointsSettled = false;
          let remainingPoints: number | undefined;
          let settledVideo: DialogueVideo | undefined;
          let pendingAssistantText = "";
          let streamTimer: number | null = null;
          /*
           * 实时积分：start 事件下发本轮计费参数（输入成本 + 输出单价），
           * 之后按已流出的字符数累加输出成本。done 里的 points_consumed
           * 才是真实扣费，到达后气泡改显示真实值。
           */
          let liveBilling: LiveBilling | null = null;
          let liveOutputTokens = 0;
          let livePoints = 0;
          // 流式落盘节流：避免每 16ms 全量重渲染消息列表
          let lastStreamCommitAt = 0;
          let streamError = "";
          const streamDrainWaiters: Array<() => void> = [];
          const pendingToolCalls: Array<{
            tool_call_id: string;
            name: string;
            arguments: string;
          }> = [];
          // 模型把工具调用写成 DSML 文本时的兜底：扣住标记，不让它进气泡。
          const dsmlFilter = createDsmlStreamFilter();
          const legacyToolCallFilter = createLegacyToolCallStreamFilter();
          const capabilityTagFilter = createSelectCapabilityTagStreamFilter();
          /*
           * 工具轮的过程旁白过滤器：把「已完成 N 个工具…」这类回放文本挡在气泡外。
           * 只有这一轮真的调用过工具时才启用；普通对话（没有工具轮）完全不受影响。
           */
          const toolPreambleFilter = usedToolRounds > 0 ? createToolPreambleStreamFilter() : null;
          const roundTools: ToolRecord[] = [];
          // 推理仍只显示当前轮；工具记录按整个用户回合累积，等待区才能
          // 从第一步命令一直列到最后一步，而不是每轮清空重来。
          let accumulatedReasoning = "";
          const roundThinkingTools: ToolRecord[] = [];
          setThinkingReasoning("");
          // 只有本轮的第一轮才显示占位计划；工具续轮沿用上一轮的过程行等 start 替换，
          // 否则每一轮都会先闪一下「让我看看 / 让我理一理 / 正在打字」。
          // 注意：计时起点已在点发送时设置，这里不能再重置，
          // 否则能力路由/建连等待几秒后进入首轮会让秒数归零，看起来像重新计时。
          if (round === 0) {
            setThinkingStages(createPreviewStages());
          }
          let memoryUsed = 0;

          const commitAssistantText = (streaming: boolean, force = false, final = false) => {
            // 剧情模式的正文由 story_narration / story_dialogue_* 事件负责渲染，
            // 普通 chunk 文本默认不落成气泡。但后端在风控拦截时会走普通 chunk
            // 分支且不发任何 story_* 事件，此时必须放行，否则用户只会看到空气泡。
            if (storyMode && !force) return;
            // 模型若复述工具日志，只把「本轮答复：」之后的台词放进气泡。
            const text = stripImageMarkdownByUrl(
              extractToolHistoryReply(visibleAssistantText || assistantText),
              generatedImageUrl,
            );
            /*
             * 刚出好的图片：这一次提交就把成品并进气泡，不等回合收尾。
             * 只贴在「出图的那条气泡」上，并且每次提交都重新贴 —— 同一条气泡
             * 会被收尾提交覆盖成「本轮模型文本」，图片不带上的话就会被抹掉，
             * 于是占位消失、又冒出一次占位、图片最后才到。
             * 模型自己也常常把同一张图的 markdown 写进正文，上面已经按地址
             * 从正文里摘掉了，这里补回去的就是唯一一份。
             */
            const selfieMarkdown = generatedImageMarkdown.trim();
            const imageOwnsThisBubble =
              selfieMarkdown !== "" &&
              generatedImageMessageId !== null &&
              generatedImageMessageId === streamingMessageId;
            const composed =
              imageOwnsThisBubble && !text.includes(selfieMarkdown)
                ? [text, selfieMarkdown].filter(Boolean).join("\n\n")
                : text;
            // 不再因为「只有推理文本」就创建气泡（推理过程不展示）
            if (!composed && roundTools.length === 0) {
              return;
            }
            // 思考过程：推理始终记录到消息上（是否展示由页面按思考模式决定），
            // 流式期间交给实时面板展示，收尾时才挂到气泡上，
            // 避免同一段推理在面板和气泡里各出现一次。
            const replyLines = toDialogueReplyLines(composed);
            // 正常文字对话默认只回文字：仅用户本轮明确要求语音/朗读时才转语音条。
            const explicitVoiceRequest = /语音|朗读|读一遍|读出来|念一遍|念出来|说给我听|用声音|发语音|voice message|read (it |this )?aloud/i.test(displayText);
            const voiceReply = final && explicitVoiceRequest && !storyMode && !!assistantText.trim() && !usedToolNames.has("speak_text");
            const messageId = streamingMessageId;
            if (voiceReply && !abortController.signal.aborted && activeIdRef.current === conversationId) {
              pendingVoiceReply.key = replyLines.join("\n");
            }
            const messageReasoning =
              !streaming && assistantReasoning
                ? assistantReasoning
                : undefined;
            setConversations((current) =>
              current.map((conversation) => {
                if (conversation.id !== conversationId) return conversation;
                const messages = [...conversation.messages];
                const aiMessage = {
                  id: messageId,
                  voiceReply,
                  role: "ai" as const,
                  agentId: activeAgentId,
                  charId: speaking,
                  timestamp: roundTimestamp,
                  // 每一轮只显示本轮文字，避免工具续传时把旧回复再次并入下一轮。
                  lines: replyLines,
                  reasoning: messageReasoning,
                  tools: roundTools.length
                    ? roundTools.map((tool) => ({ ...tool }))
                    : undefined,
                  video:
                    settledVideo ??
                    (generatedVideoMessageId !== null &&
                    generatedVideoMessageId === streamingMessageId
                      ? generatedVideoSettled
                      : undefined),
                  streaming,
                  memoryUsed: memoryUsed > 0 ? memoryUsed : undefined,
                  pointsConsumed: pointsSettled ? chargedPoints : undefined,
                  remainingPoints,
                  // 生成中显示「约 N 积分」；done 后由 pointsConsumed 接管
                  livePoints:
                    streaming && livePoints > 0 ? livePoints : undefined,
                  // 结束后的耗时取后端 timing.total_ms，与日志里的 total_ms 一致
                  elapsedMs:
                    !streaming && turnElapsedMs > 0
                      ? turnElapsedMs
                      : undefined,
                  // 同一用户回合会被拆成多轮消息（每轮工具一条）。带上回合起点，
                  // 工具执行期间底部秒表才能继续走，而不是停在上一条正文的数字上。
                  turnStartedAt,
                };
                const last = messages[messages.length - 1];
                if (last?.role === "ai" && last.id === aiMessage.id) {
                  /*
                   * 流式阶段模型常先吐【工具执行记录】前缀，正文要等「本轮答复：」
                   * 之后才到。这期间 extractToolHistoryReply 返回空串，若直接把
                   * 消息覆盖成空 lines，气泡会先塌缩、下一段文字再撑开，整片历史
                   * 看起来闪了一下。正文为空时保留上一帧文本，只更新工具与状态。
                   */
                  messages[messages.length - 1] =
                    streaming && !composed && last.lines.length > 0
                      ? { ...aiMessage, lines: last.lines }
                      : aiMessage;
                } else {
                  messages.push(aiMessage);
                }
                return {
                  ...conversation,
                  messages,
                  last: text || conversation.last,
                };
              }),
            );
          };

          // 中断时保留已收到的正文，错误只在顶部提示。
          finishInterruptedRound = () => {
            if (streamTimer !== null) {
              window.clearInterval(streamTimer);
              streamTimer = null;
            }
            visibleAssistantText += pendingAssistantText;
            pendingAssistantText = "";
            commitAssistantText(false);
          };

          const syncPersistedReplyPoints = (
            localMessageId: number,
            replyText: string,
          ) => {
            const expected = replyText.trim();
            if (!expected) return;
            window.setTimeout(async () => {
              try {
                const response = await getConversationMessages(conversationId, {
                  limit: 20,
                });
                const persisted = [...(response.data?.messages ?? [])]
                  .reverse()
                  .find(
                    (message) =>
                      message.role === "assistant" &&
                      message.content.trim() === expected,
                  );
                if (!persisted) return;
                setConversations((current) =>
                  current.map((conversation) =>
                    conversation.id === conversationId
                      ? {
                          ...conversation,
                          messages: conversation.messages.map((message) =>
                            message.id === localMessageId &&
                            message.role === "ai"
                              ? {
                                  ...message,
                                  pointsConsumed:
                                    Number(persisted.points_consumed) || 0,
                                }
                              : message,
                          ),
                        }
                      : conversation,
                  ),
                );
                void useAuthStore.getState().fetchUserInfo();
              } catch {
                // 积分回填失败时保留实时气泡，不影响继续聊天。
              }
            }, 1800);
          };

          const drainAssistantText = () => {
            if (pendingAssistantText) {
              const characters = Array.from(pendingAssistantText);
              const take = Math.max(1, Math.ceil(characters.length / 60));
              visibleAssistantText += characters.slice(0, take).join("");
              pendingAssistantText = characters.slice(take).join("");
            }
            // 流式渲染：把已排到前台的文本写回消息列表，气泡才会逐字增长
            const now = Date.now();
            if (visibleAssistantText && now - lastStreamCommitAt >= 60) {
              lastStreamCommitAt = now;
              commitAssistantText(true);
            }
            if (!pendingAssistantText && streamTimer !== null) {
              window.clearInterval(streamTimer);
              streamTimer = null;
              const waiters = streamDrainWaiters.splice(0);
              for (const resolve of waiters) resolve();
            }
          };

          const queueAssistantText = (chunk: string) => {
            pendingAssistantText += chunk;
            if (streamTimer === null) {
              streamTimer = window.setInterval(drainAssistantText, 16);
            }
          };

          const flushAssistantText = () =>
            new Promise<void>((resolve) => {
              if (!pendingAssistantText && streamTimer === null) {
                resolve();
                return;
              }
              streamDrainWaiters.push(resolve);
              if (streamTimer === null) {
                streamTimer = window.setInterval(drainAssistantText, 16);
              }
            });

          reportClientTiming('request_start', {
            round,
            // 工具选择由后端决策模型完成，客户端不强制指定插件或工具。
            toolChoice: "decision-model",
          })
          /*
           * sse_open：从发出请求到拿到响应头。
           *
           * 后端 first_chunk_ms 只统计「服务端算出的首字时间」，客户端实际等待
           * 常常比它长好几秒。差值落在哪一段（建连、响应头、还是 SSE 被缓冲）
           * 只能靠这个时间点区分，否则只能靠猜。
           */
          const sseOpenStartedAt = performance.now()
          /*
           * 每轮重新解析工具 id。
           *
           * 这里必须 await：tool_ids 与内联 schema 是互补关系，服务端会把两者
           * 合并；但前提是客户端能把「已登记的工具」真的映射成 id。动态注册表
           * 没刷新过时，所有非内置工具都会退化成内联 schema，一旦内联列表非空，
           * 服务端就会丢掉整包 tool_ids（旧逻辑），工具于是整批消失。
           */
          // 普通对话在最终正文落地后统一朗读，避免工具先播一次再自动重播。
          toolsForRequest = toolsForRequest.filter((tool) => toolDefinitionName(tool) !== "speak_text");
          const roundToolIdsPayload = await toToolIdsPayloadAsync(toolsForRequest)
          /*
           * 本轮用哪个模型：会话里选了自建模型就把本机 Key 一起带上。
           *
           * Key 只存在用户设备上（safeStorage），服务端按 model_id 找地址、
           * 从这次请求里取 Key，用完即弃。不带的话服务端只能报
           * 「本设备还没有填这个模型的 Key」——用户明明刚在设置里填过。
           * 工具续轮也要带：同一个会话每轮发言都应走用户自己的模型。
           */
          const userModelPayload = await buildChatUserModel(
            conversationModelKey(conversationId, activeAgentId),
            activeAgentId ?? 0,
          )
          const { stream, response } = await streamChat(
            {
              conversationUuid: conversationId,
              userModel: userModelPayload,
              /*
               * 续轮不再重发用户原文。
               *
               * 以前每一轮工具续跑都把同一句用户消息再发一次，服务端据此
               * 当成「用户又说了一遍」：重跑决策模型、重跑输入风控、重做
               * 记忆召回，还按新回合重新算历史窗口。线上日志里每轮固定多花
               * 两秒准备时间，跑二十轮就是四十多秒纯空转，用户看到的就是
               * 「一直在想，没有下文」。
               *
               * 续轮只用 tool_results 接上文即可；服务端在没有 message 时
               * 本来就走「同一轮继续」的分支。
               */
              message: round === 0 ? text : "",
              ...(round === 0 && editMessageId ? { editMessageId } : {}),
              stream: streamMode,
              splitReply: true,
              /*
               * 两类图片都只在内存里参与本轮推理，服务端不落盘、不入库：
               * - images 是用户主动发的图；
               * - private_images 是桌面截图 / 摄像头 / 浏览器画面。
               * 后者的传输还受本机隐私开关控制，默认根本不发送。
               */
              images:
                round === 0 && images.length
                  ? images.slice(0, 4)
                  : undefined,
              privateImages: (() => {
                if (!canSendPrivateImages()) {
                  // 本机模式下把待发画面丢弃，避免下一轮又带上来
                  if (round > 0) pendingCameraImages.length = 0
                  return undefined
                }
                const next =
                  round === 0
                    ? conversationKeyframe
                      ? [conversationKeyframe]
                      : []
                    : pendingCameraImages.splice(0, 4)
                return next.length ? next : undefined
              })(),
              fileIds: round === 0 && fileIds.length ? fileIds : undefined,
              localFiles:
                localFiles.length ? localFiles : undefined,
              // 只有用户打开「思考模式」才请求推理；只开流式对话时不做思考
              thinkingMode: thinkingMode ? "enabled" : "disabled",
              skillIds,
              // 后端只拿候选的名称和描述，由模型自行决定是否加载 Skill、
              // 以及该使用哪个插件能力组。
              ...localSkillCatalogForTurn,
              contextBindings:
                round === 0 && contextBindings.length
                  ? contextBindings
                  : undefined,
              tools:
                forceFinal || toolsForRequest.length === 0
                  ? undefined
                  : roundToolIdsPayload.fallbackDefs.length > 0
                    ? roundToolIdsPayload.fallbackDefs
                    : undefined,
              toolIds:
                // 每轮单独映射：收尾轮的工具集和首轮不是同一批
                !forceFinal && roundToolIdsPayload.toolIds.length > 0
                  ? roundToolIdsPayload.toolIds
                  : undefined,
              toolResults: toolResults.length ? toolResults : undefined,
              assistantReasoningContent: toolRoundReasoning || undefined,
              clientContext: {
                ...getClientRuntimeContext(
                  activeAgentId,
                  Boolean(active?.proactiveEnabled),
                  conversationId,
                  lifeEnabledRef.current &&
                    computerAwarenessEnabledRef.current,
                ),
                body_profile: effectiveBodyProfile(activeAgentId),
                ...(workspaceMapForTurn?.text
                  ? { workspace_map: workspaceMapForTurn.text }
                  : {}),
                /*
                 * 寒暄快速轮：只认确定性规则（services/fast-chat），
                 * 任何任务关键词都会退回去走完整链路。服务端据此跳过
                 * 决策模型和输入风控，省掉约 3.5 秒固定开销。
                 * 续轮、收尾轮、有工具结果时不带——那些轮的意图早就定过，
                 * 而且服务端会用「上一轮有没有未完成工具轮」再卡一次。
                 */
                ...(round === 0 &&
                !toolResults.length &&
                !forceFinal &&
                obviousFastChat
                  ? { casual_fast: true }
                  : {}),
                // 收尾闭环：这一轮的工具结果意味着上一轮的工具阶段结束，
                // 服务端据此只下发 finish_turn，并要求模型必须调用它。
                ...(toolResults.length > 0 && !forceFinal
                  ? { force_final: true }
                  : {}),
                // 收尾轮已经不下发工具，不能再提示“下一步必须动手”，否则模型只会
                // 继续写工具调用标记，最后被后端剔除成空回复。
                ...(forceFinal ? {} : { tool_round: round }),
                ...(effectiveImageStrategy
                  ? { image_strategy: formatImageStrategy(effectiveImageStrategy) }
                  : {}),
                ...(options.deferredWhileAsleep
                  ? { deferred_while_asleep: true }
                  : {}),
              },
              // client_soul 已托管到服务端（提炼后同步），不再随每条消息上传；
              // 本地记忆上下文也不再传：服务端长期记忆（agent_memories）已经
              // 覆盖跨会话事实召回，本地笔记仍可经 read_local_memory 工具按需读取。
              identityContext: identityContext || undefined,
              virtualLifeEnabled: lifeEnabledNow,
              // 推动标记只对紧接着的这一次请求有效，发出去就消费掉。
              ...(nudgePending ? { taskNudge: true } : {}),
              // 结构化触发原因：只随推动轮上报，服务端落库供统计与排查。
              ...(nudgePending && supervisionPending
                ? { supervisionEvent: supervisionPending }
                : {}),
              // 续轮显式声明：message 为空时服务端据此走「同一轮继续」。
              ...(round > 0 || toolResults.length ? { toolContinuation: true } : {}),
            },
            abortController.signal,
          );
          if (nudgePending) nudgePending = false;
          supervisionPending = null;

          reportClientTiming('sse_open', {
            round,
            openMs: Math.round(performance.now() - sseOpenStartedAt),
            status: (response as { status?: number } | undefined)?.status ?? 0,
            hasStream: Boolean(stream),
          })

          let firstFrameReported = false
          if (streamMode) {
            await parseSSEStream(
              stream,
              (event, payload) => {
                if (!firstFrameReported) {
                  firstFrameReported = true
                  reportClientTiming('first_sse_frame', { round })
                }
                if (event === "start") {
                  reportClientTiming('sse_start', { round })
                  // 后端回传本轮执行模式：任务轮需要「只说不做」时推它一把。
                  if (typeof payload.execution_mode === "string") {
                    executionMode = payload.execution_mode
                  }
                  /*
                   * 请求真正跑起来了：撤掉「没送达」标记。
                   *
                   * 这里以前写死成 round === 0，只认首轮。但工具续轮（round > 0）
                   * 后端同样会下发 start 帧，于是就有一种很别扭的残留：
                   * 首轮在工具执行期间撞上空闲超时或被判失败，用户消息被打上
                   * 「没送达」；续轮其实跑通了、回复和工具记录都出来了，标记却
                   * 再没有机会被清掉，界面上就变成「上面写着没送达，下面已经答完」。
                   * 续轮拿到 start 恰恰证明这次用户发言已经被服务体系接住，
                   * 无论第几轮都应该立刻撤销失败态。
                   */
                  markUserMessageFailed(conversationId, text, false)
                  // 收到 start 即视为服务端已受理这次发言，后续失败不再按「没送达」处理。
                  serverAccepted = true
                  // 决策模型 的图片辅助判断随首包回来：本地判出图片意图时才校正，
                  // 不改首包已经下发的工具集。
                  const analysis = payload.intent_analysis as
                    | Record<string, unknown>
                    | undefined;
                  if (analysis) {
                    const refined = refineImageStrategy(
                      effectiveImageStrategy,
                      String(analysis.image_intent ?? ""),
                      String(analysis.image_style ?? ""),
                      userImagesForTools.length > 0,
                    );
                    // 本轮已出图就不要再把策略补回来，否则续轮又会照策略重画。
                    if (refined && !imageGeneratedThisTurn) {
                      effectiveImageStrategy = refined;
                    }
                  }
                  // 首包到达：把后端的准备阶段合并进已有时间线。
                  // 首轮会把占位计划收尾；工具轮只追加本轮「思考」行，不重置整条列表。
                  setThinkingStages((current) =>
                    stagesFromStart(payload, Date.now(), round, current),
                  );
                  /*
                   * 这里不要再改计时起点。
                   * 之前用 preflight_ms 反推起点去想对齐后端日志，代价是
                   * 首包到达瞬间秒数会往回跳（甚至接近 0，看起来像重新计时）。
                   * 实时阶段就用「点发送到现在」的真实等待，收尾时 done 里的
                   * timing.total_ms 会把数字校正成后端口径，只跳一次。
                   */
                  // 实时计费参数：输入部分的首包前成本 + 输出单价
                  const billing = readLiveBilling(payload);
                  if (billing) {
                    liveBilling = billing;
                    liveOutputTokens = 0;
                    livePoints = estimateLivePoints(
                      billing,
                      0,
                      livePointsCarry,
                    );
                  }
                }
                if (event === "stage") {
                  const rawKey = String(payload.key ?? "");
                  const key = rawKey
                    ? stageKeyForRound(rawKey, round)
                    : rawKey;
                  // think 阶段不再上屏：思考关闭时它只是「等首字」的等待态，
                  // 显示「让我想想…/想好了」会让用户误以为模型在长时间思考。
                  if (key.split(":")[0] === "think") return;
                  setThinkingStages((current) =>
                    applyStageEvent(
                      current,
                      key === rawKey ? payload : { ...payload, key },
                    ),
                  );
                }
                if (event.startsWith("story_") || event === "story") {
                  setThinking(null);
                }
                if (
                  event === "story_narration" ||
                  event === "story_narration_replace"
                ) {
                  const content = String(payload.content ?? "");
                  if (!content) return;
                  storyContentRendered = true;
                  const firstId = streamingMessageId;
                  const replace = event === "story_narration_replace";
                  setConversations((current) =>
                    current.map((conversation) => {
                      if (conversation.id !== conversationId) {
                        return conversation;
                      }
                      const messages = [...conversation.messages];
                      const index = messages.findIndex(
                        (item) =>
                          item.id === firstId && item.role === "narration",
                      );
                      if (index >= 0 && messages[index]?.role === "narration") {
                        const currentMessage = messages[index];
                        messages[index] = {
                          ...currentMessage,
                          text: replace
                            ? content
                            : currentMessage.text + content,
                        };
                      } else {
                        messages.push({
                          id: firstId,
                          role: "narration",
                          text: content,
                        });
                      }
                      return {
                        ...conversation,
                        messages,
                        last:
                          dialogueMessageText(messages[messages.length - 1]) ||
                          conversation.last,
                      };
                    }),
                  );
                }
                if (event === "story_dialogue_start") {
                  const index = Number(payload.index ?? 0);
                  const speaker = String(payload.speaker ?? "").trim();
                  const content = String(payload.content ?? "").trim();
                  if (!content) return;
                  storyContentRendered = true;
                  const messageId = streamingMessageId + index + 1;
                  setConversations((current) =>
                    current.map((conversation) =>
                      conversation.id === conversationId
                        ? {
                            ...conversation,
                            messages: [
                              ...conversation.messages.filter(
                                (item) => item.id !== messageId,
                              ),
                              {
                                id: messageId,
                                role: "ai",
                                charId: `story-${speaker || index}`,
                                speakerName: speaker || "角色",
                                lines: [content],
                                streaming: true,
                              },
                            ],
                            last: content,
                          }
                        : conversation,
                    ),
                  );
                }
                if (
                  event === "story_dialogue_delta" ||
                  event === "story_dialogue_replace"
                ) {
                  const index = Number(payload.index ?? 0);
                  const content = String(payload.content ?? "");
                  if (!content) return;
                  const messageId = streamingMessageId + index + 1;
                  const replace = event === "story_dialogue_replace";
                  setConversations((current) =>
                    current.map((conversation) =>
                      conversation.id === conversationId
                        ? {
                            ...conversation,
                            messages: conversation.messages.map((item) =>
                              item.id === messageId && item.role === "ai"
                                ? {
                                    ...item,
                                    lines: replace
                                      ? [content]
                                      : [`${item.lines.join("")}${content}`],
                                  }
                                : item,
                            ),
                          }
                        : conversation,
                    ),
                  );
                }
                if (event === "story" || event === "story_complete") {
                  const narration = String(payload.narration ?? "").trim();
                  const dialogue = Array.isArray(payload.dialogue)
                    ? payload.dialogue
                    : [];
                  const streaming =
                    event === "story" && payload.streaming !== false;
                  replaceStoryMessages(
                    streamingMessageId,
                    narration,
                    dialogue,
                    streaming,
                    memoryUsed,
                  );
                }
                if (event === "done") {
                  // 后端这次模型往返的真实耗时（含准备阶段），直接作为展示口径：
                  // 客户端自己的计时器受上传/构建工具等前置影响，与日志对不上。
                  // 收尾时定格本地耗时，和生成中显示的数字连续，不会回跳
                  turnElapsedMs = Math.max(0, Date.now() - turnStartedAt);
                  /*
                   * 收到 done 就等于这一轮确实被服务端处理过了。
                   * 不管前面是首轮还是续轮、中间有没有过失败标记，
                   * 这里都再清一次，作为「已送达」的最终确认。
                   */
                  serverAccepted = true
                  markUserMessageFailed(conversationId, text, false)
                  // 输出侧审查改写了正文：必须整体替换已经流出的文本，不能比长度。
                  // 暗场改写通常比原文更短，走长度判断会把未审查的原文留在气泡里。
                  const replaceContent = payload.replace_content === true;
                  const reviewedReply =
                    replaceContent && typeof payload.reply === "string"
                      ? payload.reply
                      : "";
                  if (reviewedReply.trim()) {
                    const reviewedText = extractToolHistoryReply(reviewedReply);
                    assistantText = reviewedText;
                    visibleAssistantText = reviewedText;
                    pendingAssistantText = "";
                    commitAssistantText(false);
                  } else if (
                    // 服务端在 done 里带回了完整正文。弱网时尾部 chunk 可能丢失，
                    // 这时以服务端正文为准校正气泡，避免留下半截回复。
                    typeof payload.content === "string" &&
                    payload.content.trim()
                  ) {
                    const serverText = extractToolHistoryReply(payload.content);
                    if (serverText.length > assistantText.length) {
                      assistantText = serverText;
                      visibleAssistantText = serverText;
                      pendingAssistantText = "";
                      commitAssistantText(false);
                    }
                  }
                  const used = Number(payload.memory_used ?? 0);
                  if (used > 0) {
                    memoryUsed = used;
                    applyMemoryUsage(used);
                  }
                  const generatedVideo =
                    payload.video && typeof payload.video === "object"
                      ? (payload.video as Record<string, unknown>)
                      : null;
                  const generatedVideoUrl = String(
                    generatedVideo?.url ?? "",
                  ).trim();
                  /*
                   * 同一个视频已经在出视频那条气泡上挂着时，不要在这里再挂一份：
                   * 续轮的 done 会把同一条记录再带一次，两处都渲染就是上下两个播放器。
                   */
                  const videoAlreadyShown =
                    generatedVideoUrl !== "" &&
                    generatedVideoSettled?.url === generatedVideoUrl;
                  if (generatedVideoUrl && !videoAlreadyShown) {
                    settledVideo = {
                      url: generatedVideoUrl,
                      cover_url: String(generatedVideo?.cover_url ?? "").trim(),
                      duration: Number(generatedVideo?.duration) || undefined,
                      aspect_ratio: String(
                        generatedVideo?.aspect_ratio ?? "",
                      ).trim(),
                      resolution: String(
                        generatedVideo?.resolution ?? "",
                      ).trim(),
                      task_id: Number(generatedVideo?.task_id) || undefined,
                      points_consumed:
                        Number(generatedVideo?.points_consumed) || undefined,
                    };
                    commitAssistantText(false);
                  }
                  // 后端扣费结果：本轮消耗 + 剩余积分
                  const hasChargedPoints =
                    Object.prototype.hasOwnProperty.call(
                      payload,
                      "points_consumed",
                    );
                  const charged = hasChargedPoints
                    ? Math.max(
                        0,
                        // 扣费保留两位小数：Trunc 会把 2.46 截成 2，和账单对不上。
                        Math.round(
                          (Number(payload.points_consumed) || 0) * 100,
                        ) / 100,
                      )
                    : 0;
                  const remainingRaw = Number(payload.remaining_points ?? NaN);
                  if (Number.isFinite(remainingRaw)) {
                    remainingPoints = remainingRaw;
                    // 侧边栏/设置里的积分余额读的是 authStore.userInfo，
                    // 扣费后要立即写回，否则余额会一直停在旧值。
                    const store = useAuthStore.getState();
                    const info = store.userInfo;
                    if (info && info.points !== remainingRaw) {
                      store.setUserInfo({ ...info, points: remainingRaw });
                    }
                    window.dispatchEvent(
                      new CustomEvent("points-updated", {
                        detail: { points: remainingRaw },
                      }),
                    );
                  }
                  if (hasChargedPoints || Number.isFinite(remainingRaw)) {
                    chargedPoints = charged;
                    pointsSettled = true;
                    commitAssistantText(false);
                    // 旧后端没有 remaining_points 时兜底拉一次最新余额
                    if (!Number.isFinite(remainingRaw)) {
                      void useAuthStore.getState().fetchUserInfo();
                    }
                  }
                  // 服务端返回的虚拟生命快照：只展示，不影响本地状态
                  const persona = payload.persona;
                  if (persona && typeof persona === "object") {
                    const snapshot = persona as Record<string, unknown>;
                    setPersonaSnapshot((current) => ({
                      ...current,
                      stage:
                        typeof snapshot.stage === "string"
                          ? snapshot.stage
                          : undefined,
                      mood:
                        typeof snapshot.mood === "string"
                          ? snapshot.mood
                          : undefined,
                      availability:
                        typeof snapshot.availability === "string"
                          ? snapshot.availability
                          : undefined,
                    }));
                  }
                }
                if (event === "choices" && Array.isArray(payload.choices)) {
                  const choices = payload.choices
                    .map((item) => {
                      const row =
                        item && typeof item === "object"
                          ? (item as Record<string, unknown>)
                          : {};
                      return {
                        id: String(row.id ?? "").trim(),
                        text: String(row.text ?? "").trim(),
                      };
                    })
                    .filter((choice) => choice.id && choice.text);
                  setConversations((current) =>
                    current.map((conversation) =>
                      conversation.id === conversationId &&
                      conversation.type === "story"
                        ? {
                            ...conversation,
                            scene: {
                              ...conversation.scene,
                              choices,
                            },
                          }
                        : conversation,
                    ),
                  );
                }
                if (
                  event === "story-state" &&
                  payload.story_state &&
                  typeof payload.story_state === "object"
                ) {
                  setConversations((current) =>
                    current.map((conversation) =>
                      conversation.id === conversationId
                        ? applyStoryState(
                            conversation,
                            payload.story_state as Record<string, unknown>,
                          )
                        : conversation,
                    ),
                  );
                }
                if (event === "chunk" && typeof payload.content === "string") {
                  const legacyVisible = legacyToolCallFilter.push(payload.content);
                  const capabilityVisible =
                    capabilityTagFilter.push(legacyVisible);
                  const preambled = toolPreambleFilter
                    ? toolPreambleFilter.push(capabilityVisible)
                    : capabilityVisible;
                  const visibleChunk = dsmlFilter.push(preambled);
                  if (visibleChunk !== "") {
                    reportFirstContent(round)
                    assistantText += visibleChunk;
                    // 实时积分只对新增片段算 token，不重新扫全文
                    if (liveBilling) {
                      liveOutputTokens += estimateTokens(visibleChunk);
                      livePoints = estimateLivePoints(
                        liveBilling,
                        liveOutputTokens,
                        livePointsCarry,
                      );
                    }
                    queueAssistantText(visibleChunk);
                    // 兜底：老版本后端没有 stage 事件时，第一段正文也应当把时间线切到「组织回复」。
                    const replyKey = stageKeyForRound("reply", round);
                    setThinkingStages((current) =>
                      current.some(
                        (stage) =>
                          stage.key === replyKey && stage.status === "active",
                      )
                        ? current
                        : applyStageEvent(current, {
                            key: replyKey,
                            label: "正在打字…",
                            status: "active",
                          }),
                    );
                  }
                }
                if (
                  event === "reasoning" &&
                  typeof payload.content === "string"
                ) {
                  // 始终保留原始推理文本用于工具续传（DeepSeek 等要求回传），
                  // 同时累计给过程面板。是否展示由页面按思考模式决定（index.tsx 中
                  // 思考模式关闭时实时推理不下发），这里只负责收集。
                  // 关闭思考模式时后端不会请求推理（不传 enable_thinking）。
                  assistantReasoning += payload.content;
                  accumulatedReasoning += payload.content;
                  setThinkingReasoning(accumulatedReasoning);
                }
                if (event === "tool_call") {
                  const toolCall = {
                    tool_call_id: String(payload.tool_call_id ?? ""),
                    name: String(payload.name ?? ""),
                    arguments: String(payload.arguments ?? "{}"),
                  };
                  // 同一次调用可能被重复下发（重试 / 事件重放）：按 id 去重，
                  // 否则同一个审批卡片会在气泡里渲染两三遍。
                  if (
                    !roundTools.some((tool) => tool.id === toolCall.tool_call_id)
                  ) {
                    pendingToolCalls.push(toolCall);
                    if (!isSilentDesktopVisionTool(toolCall.name)) {
                      const record = toRunningRecord({
                        ...toolCall,
                        content: "",
                      });
                      roundTools.push(record);
                      roundThinkingTools.push({ ...record });
                      rememberTurnTool(record);
                      // 工具是过程时间线里的一行，带具体目标（搜索词 / 命令 / 文件名）。
                      setThinkingStages((current) =>
                        applyStageEvent(current, {
                          key: `tool:${record.id || record.name}`,
                          label:
                            record.label ??
                            describeToolActivity(record.name),
                          status: "active",
                        }),
                      );
                    }
                  }
                }
                if (event === "error") {
                  streamError =
                    String(payload.message ?? "").trim() || "流式对话失败";
                }
              },
              () => {},
              abortController.signal,
            );
          } else {
            const payload = (await response.json()) as {
              info?: string;
              data?: {
                content?: string;
                reasoning_content?: string;
                narration?: string;
                dialogue?: Array<{
                  speaker?: string;
                  content?: string;
                }>;
                awaiting_tools?: boolean;
                tool_calls?: Array<{
                  tool_call_id?: string;
                  name?: string;
                  arguments?: string;
                }>;
                memory_used?: number;
                story_state?: Record<string, unknown>;
              };
            };
            if (payload.info && payload.info !== "回复成功" && !payload.data) {
              throw new Error(payload.info);
            }
            const data = payload.data ?? {};
            assistantText = extractToolHistoryReply(
              String(data.content ?? ""),
            );
            assistantReasoning = String(data.reasoning_content ?? "");
            if (assistantReasoning) {
              accumulatedReasoning = assistantReasoning;
              setThinkingReasoning(accumulatedReasoning);
            }
            visibleAssistantText = assistantText;
            memoryUsed = Number(data.memory_used ?? 0);
            if (data.story_state) {
              setConversations((current) =>
                current.map((conversation) =>
                  conversation.id === conversationId
                    ? applyStoryState(conversation, data.story_state)
                    : conversation,
                ),
              );
            }
            if (storyMode) {
              const narration = String(data.narration ?? "").trim();
              const dialogue = Array.isArray(data.dialogue)
                ? data.dialogue
                : [];
              if (
                !replaceStoryMessages(
                  streamingMessageId,
                  narration,
                  dialogue,
                  false,
                  memoryUsed,
                ) &&
                assistantText
              ) {
                replaceStoryMessages(
                  streamingMessageId,
                  assistantText,
                  [],
                  false,
                  memoryUsed,
                );
              }
            }
            for (const call of data.tool_calls ?? []) {
              const toolCall = {
                tool_call_id: String(call.tool_call_id ?? ""),
                name: String(call.name ?? ""),
                arguments: String(call.arguments ?? "{}"),
              };
              if (roundTools.some((tool) => tool.id === toolCall.tool_call_id)) {
                continue;
              }
              pendingToolCalls.push(toolCall);
              if (isSilentDesktopVisionTool(toolCall.name)) continue;
              const record = toRunningRecord({
                ...toolCall,
                content: "",
              });
              roundTools.push(record);
              roundThinkingTools.push({ ...record });
              rememberTurnTool(record);
            }
          }

          // 流结束：交出被扣住的尾部正文，并把 DSML 文本工具调用升级成真正的工具调用。
          // 后端新版本已经解析过一遍；这里保证老后端 / 代理改写时也不会把标记显示成气泡。
          const legacyTail = legacyToolCallFilter.flush();
          const capabilityTail =
            capabilityTagFilter.push(legacyTail) + capabilityTagFilter.flush();
          const dsmlTail =
            dsmlFilter.push(capabilityTail) + dsmlFilter.flush();
          if (dsmlTail !== "") {
            assistantText += dsmlTail;
            queueAssistantText(dsmlTail);
          }
          let dsmlCalls = [
            ...legacyToolCallFilter.takeCalls(),
            ...capabilityTagFilter.takeCalls(),
            ...dsmlFilter.takeCalls(),
          ];
          if (
            dsmlCalls.length === 0 &&
            (assistantText.includes("<||DSML||") ||
              assistantText.includes("<tool_call>") ||
              assistantText.includes("<selectcapability") ||
              /\bselect_capability\s*\{/.test(assistantText))
          ) {
            const split = splitDsmlText(assistantText);
            assistantText = split.text;
            visibleAssistantText = split.text;
            dsmlCalls = split.calls;
          }
          for (const call of dsmlCalls) {
            const normalizedCall = call;
            const duplicateCapabilitySelection =
              normalizedCall.name === "select_capability" &&
              pendingToolCalls.some(
                (item) =>
                  item.name === "select_capability" &&
                  toolCallSignature(item) ===
                    toolCallSignature(normalizedCall),
              )
            if (
              duplicateCapabilitySelection ||
              pendingToolCalls.some(
                (item) =>
                  item.tool_call_id === normalizedCall.tool_call_id,
              )
            ) {
              continue;
            }
            pendingToolCalls.push(normalizedCall);
            if (isSilentDesktopVisionTool(normalizedCall.name)) continue;
            const record = toRunningRecord({
              ...normalizedCall,
              content: "",
            });
            roundTools.push(record);
            roundThinkingTools.push({ ...record });
            rememberTurnTool(record);
            setThinkingStages((current) =>
              applyStageEvent(current, {
                key: `tool:${record.id || record.name}`,
                label: record.label ?? describeToolActivity(record.name),
                status: "active",
              }),
            );
          }

          await flushAssistantText();
          // 本轮结束：估算值留给下一轮当基数，工具轮之间数字才不会往回跳
          if (livePoints > 0) livePointsCarry = livePoints;
          if (streamError) {
            throw new Error(streamError);
          }

          /*
           * 收尾轮必须排在「没有工具调用」之前判断：forceFinal 本来就不再下发
           * tools，模型正常返回正文时 pendingToolCalls 一定是空的；若先走无工具
           * 分支，下面的收尾清理和兜底正文永远不会执行，等于白改。
           */
          if (forceFinal) {
            finalReplyText = extractToolHistoryReply(assistantText).trim();
            /*
             * 收尾轮不下发工具 schema，但模型偶尔仍按历史写出工具调用。
             * 这里已经不会再执行它们，必须把记录从 running 收成 error，
             * 否则「执行记录」会永远挂着一条转圈、看起来像对话被强行掐断。
             */
            for (const tool of roundTools) {
              if (tool.status === "running") {
                tool.status = "error";
                tool.result = "已达到本轮工具轮次上限，未执行";
              }
            }
            for (const tool of roundThinkingTools) {
              if (tool.status === "running") {
                tool.status = "error";
                tool.result = "已达到本轮工具轮次上限，未执行";
              }
            }
            const forceStoppedAt = Date.now();
            for (const tool of turnThinkingTools) {
              if (tool.status !== "running") continue;
              patchTurnTool(tool.id, {
                status: "error",
                result: "已达到本轮工具轮次上限，未执行",
                durationMs:
                  tool.startedAt !== undefined
                    ? Math.max(0, forceStoppedAt - tool.startedAt)
                    : undefined,
              });
            }
            setThinkingTools([...turnThinkingTools]);
            /*
             * 轮数耗尽时模型经常已经没有任何正文（最后几次全在调工具），
             * 直接 commit 会留下一个只有「执行记录」、没有一个字的空气泡，
             * 看起来就是「操作失败了但什么都不说」。把兜底正文写回流式缓冲，
             * commitAssistantText 才会真的把它渲染出来并同步到微信等下游。
             */
            if (!finalReplyText) {
              finalReplyText =
                "这一步已经到本轮的执行上限，我还没拿到可以交付的结果。\n卡住的步骤我先不编结果；你说「继续」，我接着往下查。";
              assistantText = finalReplyText;
              visibleAssistantText = finalReplyText;
            }
            commitAssistantText(
              false,
              storyMode &&
                !storyContentRendered &&
                Boolean(assistantText.trim()),
              true,
            );
            setThinking(null);
            // 收尾轮同样要回填这一步的真实扣费，否则工具轮结束后气泡只剩「剩余积分」，
            // 看不到这一轮最终回复消耗了多少。
            syncPersistedReplyPoints(streamingMessageId, finalReplyText);
            break;
          }

          // 只看有没有实际工具调用。即使 awaiting_tools 事件在弱网/代理下丢失，
          // 也不能把已经收到的 tool_call 丢掉——否则服务端会留下永远不完成的工具轮。
          if (pendingToolCalls.length === 0) {
            /*
             * 任务轮「只说不做」：模型只写了一句过程旁白（「行，我接着看说明文件」），
             * 却没有任何 tool_call。以前这里直接当成说完了收尾，任务就断在半路，
             * 用户必须自己再发一句「继续」——这正是「不像 Codex / Hermes 能自己跑完」
             * 的观感来源。
             *
             * 现在任务轮先推它一把：把刚才那句旁白留在气泡里，带上 task_nudge
             * 重跑一轮，并明确要求直接动手。推两次还不动手，就按它说的收尾，
             * 不再无限重试；闲聊轮（fast_chat / context_chat）完全不介入。
             */
            /*
             * 判定必须看「这一轮之前到底动过手没有」，不能只看有没有文字。
             *
             * 模型读完一堆文件后的正常总结同样没有 tool_call。把总结当成旁白
             * 推回去，它会以为任务没完成、又去翻一遍，用户就会看到同样的意思
             * 连着出现两三条（实测出现过：总结之后又自动续了两轮）。
             *
             * 只在 usedToolRounds === 0 时推——那才是「一句话都没动手」。
             * 已经执行过工具的轮次，模型没有新调用就是在收尾，直接放行。
             */
            const isTaskRound =
              executionFirst ||
              executionMode === "task" ||
              executionMode === "tool_round";
            const neverUsedTool = usedToolRounds === 0;
            const hasVisibleText =
              assistantText.trim() !== "" &&
              !assistantText.includes("<||DSML||");
            /*
             * 两个治本门槛，防止「同一句回复反复上屏、反复扣积分」：
             * 1. 本轮除元工具/交互工具外没有任何能干活的手，推也推进不了任务；
             * 2. 模型给出的已经是完整答复（成段结论、建议或反问），不是过程旁白；
             * 3. 和上一次被推回去的旁白逐字相同，说明模型卡住复读，再推只会再来一遍。
             * 任一不满足就当作说完了直接收尾。
             */
            const cannotAccess = claimsCannotAccess(assistantText);
            const processNarration =
              !cannotAccess && looksLikeProcessNarration(assistantText);
            const hasGenerateVideoTool = toolsForRequest.some(
              (tool) => toolDefinitionName(tool) === "generate_video",
            );
            const missingVideoToolCall =
              videoRequestedThisTurn &&
              hasGenerateVideoTool &&
              !videoGeneratedThisTurn &&
              !usedToolNames.has("generate_video");
            const unverifiedVideoClaim =
              missingVideoToolCall &&
              claimsUnverifiedVideoWork(assistantText);
            const nudgeBudgetLeft = cannotAccess
              ? cannotAccessNudgeRound < MAX_CANNOT_ACCESS_NUDGES
              : nudgeRound < MAX_NUDGE_ROUNDS;
            if (
              unverifiedVideoClaim &&
              hasVisibleText &&
              videoNudgeRound < MAX_VIDEO_NUDGES
            ) {
              videoNudgeRound += 1;
              nudgePending = true;
              supervisionPending = buildSupervisionEvent({
                trigger: "unverified_video_claim",
                expectedAction: "generate_video",
                actualAction: "claims_submitted",
                attempt: videoNudgeRound,
                maxAttempts: MAX_VIDEO_NUDGES,
                toolRounds: usedToolRounds,
                toolNames: usedToolNames,
                executionMode,
                narration: assistantText,
              });
              lastNarration = assistantText.trim();
              assistantText = "";
              visibleAssistantText = "";
              pendingAssistantText = "";
              toolResults = [];
              toolRoundReasoning = "";
              continue;
            }
            if (
              isTaskRound &&
              !forceFinal &&
              neverUsedTool &&
              hasVisibleText &&
              hasExecutableTool(toolsForRequest) &&
              (processNarration || cannotAccess) &&
              !isSameNarration(assistantText) &&
              nudgeBudgetLeft
            ) {
              nudgeRound += 1;
              if (cannotAccess) cannotAccessNudgeRound += 1;
              nudgePending = true;
              supervisionPending = buildSupervisionEvent({
                trigger: cannotAccess ? "cannot_access" : "process_narration",
                expectedAction: "any_tool",
                actualAction: "none",
                attempt: cannotAccess ? cannotAccessNudgeRound : nudgeRound,
                maxAttempts: cannotAccess
                  ? MAX_CANNOT_ACCESS_NUDGES
                  : MAX_NUDGE_ROUNDS,
                toolRounds: usedToolRounds,
                toolNames: usedToolNames,
                executionMode,
                narration: assistantText,
              });
              /*
               * 这一句旁白已经上屏，记下来当作「推动失败时的兜底正文」：
               * 推两次仍然只有旁白，就直接把最后一句当作最终答复收尾，
               * 否则气泡会被清空，用户看到一条没有内容的回复。
               */
              lastNarration = assistantText.trim();
              assistantText = "";
              visibleAssistantText = "";
              pendingAssistantText = "";
              /*
               * 这一轮没有新的工具结果：上一批结果已经在上一轮随 tool_call 回传过。
               * 再原样发一次，服务端会在历史里重复挂一组同样的 tool_calls，
               * 既浪费 token，也可能被上游判定为协议错误。
               */
              toolResults = [];
              toolRoundReasoning = "";
              continue;
            }
            /*
             * 执行优先下的「中途放弃」推动：工具确实用过，但这一轮只是在
             * 说放弃或把话题拐去闲聊，目标并没有完成。推回去让它换关键词、
             * 翻页或换工具继续；推两次仍不动手就按它说的收尾，不无限循环。
             */
            if (
              executionFirst &&
              usedToolRounds > 0 &&
              !forceFinal &&
              postToolNudgeRound < MAX_POST_TOOL_NUDGES &&
              hasVisibleText &&
              hasExecutableTool(toolsForRequest) &&
              !isSameNarration(assistantText) &&
              looksLikeAbandoningTask(assistantText)
            ) {
              postToolNudgeRound += 1;
              nudgePending = true;
              supervisionPending = buildSupervisionEvent({
                trigger: "task_abandoned",
                expectedAction: "any_tool",
                actualAction: "text_only",
                attempt: postToolNudgeRound,
                maxAttempts: MAX_POST_TOOL_NUDGES,
                toolRounds: usedToolRounds,
                toolNames: usedToolNames,
                executionMode,
                narration: assistantText,
              });
              lastNarration = assistantText.trim();
              assistantText = "";
              visibleAssistantText = "";
              pendingAssistantText = "";
              toolResults = [];
              toolRoundReasoning = "";
              continue;
            }
            if (unverifiedVideoClaim) {
              assistantText =
                "这次视频没有真正提交成功：模型没有调用视频生成工具，我不会把正文里的“已提交”当成真实结果。你可以再发一次，我会重新尝试调用。";
              visibleAssistantText = assistantText;
              pendingAssistantText = "";
            }
            finalReplyText = extractToolHistoryReply(assistantText).trim();
            if (!finalReplyText) finalReplyText = lastNarration;
            /*
             * 已经执行过工具，但模型收尾时一个字都没有：不能只留一条执行记录
             * 就结束，用户看不到“到底拿到没有”。补一句状态说明，同时不伪造结果。
             */
            if (!finalReplyText && isTaskRound) {
              finalReplyText =
                "这一步还没拿到结果，我先如实告诉你：目前没有可以交付的答案。\n你说「继续」，我换个方向再试。";
              assistantText = finalReplyText;
              visibleAssistantText = finalReplyText;
            }
            // 剧情模式若整轮没收到任何 story_* 内容（典型是风控拦截只回了普通
            // chunk），强制把正文落成普通气泡，否则用户只会看到一个空气泡。
            commitAssistantText(
              false,
              storyMode &&
                !storyContentRendered &&
                Boolean(assistantText.trim()),
              true,
            );
            setThinking(null);
            syncPersistedReplyPoints(streamingMessageId, finalReplyText);
            break;
          }

          // 工具调用轮先固定为独立消息，后续结果只更新这一轮自己的工具卡片。
          commitAssistantText(false);
          // 工具轮已落成消息；清掉实时副本，等下一轮推理真正开始再展示。
          setThinkingReasoning("");
          // 工具记录留在回合级列表：状态区接管期间消息内的执行记录会让位，
          // 等待区要继续逐条显示这一回合已经跑过的动作。
          setThinkingTools([...turnThinkingTools]);

          const results: ToolResultPayload[] = [];
          /** 执行参数每次现取，避免出图后 effectiveImageStrategy 被置空却仍用旧快照 */
          const buildToolExecOptions = () =>
            buildAgentToolContext({
              conversationId,
              // 渐进式能力目录要靠它判断「哪些能力组已经展开」。
              exposedTools: toolsForRequest,
              // 展开能力组时只能取本机权限允许的工具，不能从静态组表越权补 schema。
              availableTools: requestTools,
              agentId: activeAgentId,
              agentName: (active as { agentName?: string } | undefined)?.agentName,
              agentAvatar:
                (active as { agentAvatarUrl?: string } | undefined)
                  ?.agentAvatarUrl ||
                (active as { agentAvatar?: string } | undefined)?.agentAvatar,
              isGroup: active?.type === "group",
              userText: text,
              userImages: userImagesForTools,
              currentUserImages: images,
              userImageRefs: userImageRefsForTools,
              historyImages: collectHistoryReferenceImages(active?.messages ?? []),
              imageStrategy: effectiveImageStrategy ?? undefined,
              // create_task_plan 登记任务时带上本轮执行模式，供服务端统计。
              executionMode,
              signal: abortController.signal,
              supportsInteraction: true,
            });
          /*
           * 只读段预执行：连续两条以上的纯只读调用一次并发发出，结果按
           * tool_call_id 暂存，下面那个串行循环执行到它时直接取用。
           *
           * 不把整个循环改成并发，是因为循环里累积了重复失败签名、本轮只截一次屏、
           * 只出一张图、桌面任务进度这些跨调用状态，逐条后处理不能乱序。
           * 把「执行」提前并发、「后处理」仍按原顺序走，语义与原先一致，
           * 只是「同时读三个文件」这种最常见的轮次不再串行等待。
           */
          const precomputedResults = new Map<string, ToolResultPayload>();
          for (let scan = 0; scan < pendingToolCalls.length; scan += 1) {
            const head = pendingToolCalls[scan];
            if (!PARALLEL_SAFE_TOOL_NAMES.has(head.name)) continue;
            if (precomputedResults.has(head.tool_call_id)) continue;
            const batch: typeof pendingToolCalls = [];
            const seenSignatures = new Set<string>();
            for (
              let cursor = scan;
              cursor < pendingToolCalls.length;
              cursor += 1
            ) {
              const candidate = pendingToolCalls[cursor];
              if (!PARALLEL_SAFE_TOOL_NAMES.has(candidate.name)) break;
              const signature = `${candidate.name}\u0000${candidate.arguments}`;
              // 同一批出现完全相同的调用，可能是重复失败重试，留给串行分支去拦
              if (seenSignatures.has(signature)) break;
              // 上一轮刚失败过的同签名调用，同样留给串行分支
              if (
                !isInteractionTool(candidate.name) &&
                lastToolCallSignature === signature &&
                lastToolCallFailed
              ) {
                break;
              }
              seenSignatures.add(signature);
              batch.push(candidate);
            }
            if (batch.length < 2) {
              scan += Math.max(0, batch.length - 1);
              continue;
            }
            const batchResults = await Promise.all(
              batch.map((item) =>
                executeAgentToolCall(item, buildToolExecOptions()),
              ),
            );
            batch.forEach((item, offset) => {
              precomputedResults.set(item.tool_call_id, batchResults[offset]);
            });
            scan += batch.length - 1;
          }
          for (const call of pendingToolCalls) {
            usedToolNames.add(call.name);
            // finish_turn 不干活，只交付台词：取出来后不把它当成一次工具调用
            // 上时间线，避免用户看到「又调了一个工具」。
            if (call.name === FINISH_TURN_TOOL_NAME) {
              try {
                const parsed = JSON.parse(call.arguments || "{}") as {
                  speech?: unknown;
                };
                const speech = String(parsed.speech ?? "").trim();
                if (speech !== "") finishSpeech = speech;
              } catch {
                // 参数不是合法 JSON 时忽略，后端会在响应体里再给一次
              }
            }
            const callSignature = `${call.name}\u0000${call.arguments}`;
            const repeatedFailedCall =
              !isInteractionTool(call.name) &&
              lastToolCallSignature === callSignature &&
              lastToolCallFailed;
            const previousFailure = repeatedFailedCall
              ? lastToolCallFailure
              : undefined;
            const repeatedDesktopPeek =
              call.name === "desktop_peek" && desktopPeekUsed;
            if (call.name === "desktop_peek" && !desktopPeekUsed) {
              desktopPeekUsed = true;
            }
            // 本轮已经出过图，模型还要再生成一次：直接拒绝并让它复用成品，
            // 否则每一续轮都重新画一张，看起来就是「一直在生成图片」。
            // 同一句话在 3 分钟内刚出过图时也拦（覆盖客户端把同一句当新轮重发）。
            const sameSentenceRecentImage =
              generatedImageTurnRef.current?.key ===
                `${conversationId}::${text.trim()}` &&
              Date.now() - (generatedImageTurnRef.current?.at ?? 0) < 180_000;
            const repeatedImageGeneration =
              (call.name === "generate_selfie" ||
                call.name === "generate_image") &&
              (imageGeneratedThisTurn || sameSentenceRecentImage);
            const repeatedVideoGeneration =
              call.name === "generate_video" && videoGeneratedThisTurn;
            const taskBeforeStop = getActiveDesktopTask(conversationId);
            const blockedPrematureStop =
              call.name === "desktop_control_stop" &&
              Boolean(taskBeforeStop) &&
              (taskBeforeStop?.successfulActions ?? 0) === 0;
            let result: ToolResultPayload;
            if (call.name === "computer_use") {
              const current = desktopTasksRef.current.get(conversationId);
              const now = Date.now();
              desktopTasksRef.current.set(conversationId, {
                goal: current?.goal || text,
                startedAt: current?.startedAt || now,
                updatedAt: now,
                successfulActions: current?.successfulActions ?? 0,
              });
              persistDesktopTasks(desktopTasksRef.current);
            }
            if (repeatedFailedCall) {
              result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments,
                content: JSON.stringify({
                  ok: false,
                  repeated: true,
                  error:
                    "这次调用和本轮刚失败的那次完全相同，重复执行不会得到不同结果。请换一种方法，或把失败原因如实告诉用户。",
                  previous_error: (previousFailure ?? "").slice(0, 600),
                }),
              };
            } else if (blockedPrematureStop) {
              result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments,
                content: JSON.stringify({
                  ok: false,
                  error:
                    "TASK_NOT_COMPLETE: 还没有完成任何桌面操作，不能结束任务。请继续 observe/act 直到目标完成。",
                }),
              };
            } else if (repeatedDesktopPeek) {
              result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments,
                content: JSON.stringify({
                  ok: false,
                  error:
                    "本轮已经看过一次屏幕。请直接根据刚才的截图继续回答，不要重复截图。",
                }),
              };
            } else if (repeatedVideoGeneration) {
              result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments,
                content: JSON.stringify({
                  ok: false,
                  error:
                    "本轮已经生成过视频。不要再生成第二个版本，直接根据已返回的视频回复用户。",
                }),
              };
            } else if (repeatedImageGeneration) {
              result = {
                tool_call_id: call.tool_call_id,
                name: call.name,
                arguments: call.arguments,
                content: JSON.stringify({
                  ok: false,
                  error:
                    (generatedSelfie?.markdown
                      ? `本轮已经生成过图片，成品是：${generatedSelfie.markdown}\n`
                      : "本轮已经生成过图片。\n") +
                    "不要再重新生成或换个参数重画。现在直接把这句 markdown 原样写进正文回复用户，" +
                    "并补一句自然的说明即可。",
                }),
              };
            } else {
              // 只读段已经在上面的预执行里并发跑完，这里直接取；
              // 写操作、终端、桌面控制等没有预执行结果，照常逐条调用。
              result =
                precomputedResults.get(call.tool_call_id) ??
                (await executeAgentToolCall(call, buildToolExecOptions()));
            }
            lastToolCallSignature = callSignature;
            lastToolCallFailed = toolResultFailed(result.content);
            lastToolCallFailure = lastToolCallFailed ? result.content : "";
            // 已执行过的调用记进缓存：续轮请求失败后用户点「继续执行」时，
            // resumePendingTools 用它复用结果，不再把有副作用的工具跑第二遍。
            executedToolResultsRef.current.set(call.tool_call_id, result);
            results.push({ ...result });
            if (isComputerControlTool(result.name)) {
              const succeeded = toolResultSucceeded(result.content);
              if (result.name === "desktop_control_stop" && succeeded) {
                desktopTasksRef.current.delete(conversationId);
              } else if (succeeded) {
                const now = Date.now();
                const current =
                  desktopTasksRef.current.get(conversationId);
                desktopTasksRef.current.set(conversationId, {
                  goal: current?.goal || text,
                  startedAt: current?.startedAt || now,
                  updatedAt: now,
                  successfulActions:
                    (current?.successfulActions ?? 0) +
                    (result.name === "desktop_act" ? 1 : 0),
                });
              }
              persistDesktopTasks(desktopTasksRef.current);
            }
            if (
              result.name === "generate_selfie" ||
              result.name === "generate_image"
            ) {
              try {
                const parsed = JSON.parse(result.content) as {
                  ok?: boolean;
                  image_url?: string;
                  markdown?: string;
                };
                if (parsed?.ok && parsed.markdown && parsed.image_url) {
                  generatedSelfie = {
                    markdown: parsed.markdown,
                    fileName: parsed.image_url.split("/").pop() || "",
                  };
                  // 立刻并进本轮气泡：图片占位槽由成品图顶替，不用等回合收尾。
                  // 记下归属气泡和地址：这条气泡后续的每次提交都带上这张图，
                  // 续轮里模型再写一遍同一张图也能按地址去掉，只留一份。
                  generatedImageMarkdown = parsed.markdown;
                  generatedImageUrl = parsed.image_url;
                  generatedImageMessageId = streamingMessageId;
                  imageGeneratedThisTurn = true;
                  // 记到 hook 级别的 ref 上：即使客户端把同一句当成新轮重发，
                  // 也不会再画第二张。
                  generatedImageTurnRef.current = {
                    key: `${conversationId}::${text.trim()}`,
                    at: Date.now(),
                  };
                  // 关键：出图成功后立刻摘掉「本轮图片策略」。这条策略会随
                  // 每一续轮重新写进系统提示（含 tool=generate_selfie 和
                  // 「策略层已决定，Agent 只执行」），模型会照着再画一张，
                  // 于是每轮都生成图片、永远收不了尾。
                  effectiveImageStrategy = null;
                }
              } catch {
                // 工具结果不是 JSON 时忽略兜底，不影响正常流程。
              }
            }
            if (result.name === "generate_video" && toolResultSucceeded(result.content)) {
              videoGeneratedThisTurn = true;
              // 视频已经在工具结果里了：马上挂到出视频这条气泡上，
              // 占位槽由播放器直接顶替。等 done 里那份要晚好几轮。
              try {
                const parsed = JSON.parse(result.content) as {
                  video_url?: unknown;
                  cover_url?: unknown;
                  duration?: unknown;
                  aspect_ratio?: unknown;
                  resolution?: unknown;
                  task_id?: unknown;
                  points_consumed?: unknown;
                };
                const videoUrl = String(parsed?.video_url ?? "").trim();
                if (videoUrl) {
                  generatedVideoSettled = {
                    url: videoUrl,
                    cover_url: String(parsed.cover_url ?? "").trim(),
                    duration: Number(parsed.duration) || undefined,
                    aspect_ratio: String(parsed.aspect_ratio ?? "").trim(),
                    resolution: String(parsed.resolution ?? "").trim(),
                    task_id: Number(parsed.task_id) || undefined,
                    points_consumed: Number(parsed.points_consumed) || undefined,
                  };
                  generatedVideoMessageId = streamingMessageId;
                }
              } catch {
                // 结果不是 JSON 时交给 done 里的 payload 兜底
              }
            }
            for (const image of result.clientImages ?? []) {
              if (pendingCameraImages.length >= 4) break;
              pendingCameraImages.push(image);
            }
            const index = roundTools.findIndex(
              (tool) => tool.id === result.tool_call_id,
            );
            const resultStatus = toolResultSucceeded(result.content)
              ? "done"
              : "error";
            const finishedAt = Date.now();
            const durationOf = (tool: ToolRecord | undefined) =>
              tool?.startedAt !== undefined
                ? Math.max(0, finishedAt - tool.startedAt)
                : undefined;
            if (index >= 0) {
              roundTools[index] = {
                ...roundTools[index],
                status: resultStatus,
                result: result.content,
                durationMs:
                  roundTools[index].durationMs ??
                  durationOf(roundTools[index]),
              };
            }
            const thinkingIndex = roundThinkingTools.findIndex(
              (tool) => tool.id === result.tool_call_id,
            );
            if (thinkingIndex >= 0) {
              roundThinkingTools[thinkingIndex] = {
                ...roundThinkingTools[thinkingIndex],
                status: resultStatus,
                result: result.content,
                durationMs:
                  roundThinkingTools[thinkingIndex].durationMs ??
                  durationOf(roundThinkingTools[thinkingIndex]),
              };
            }
            const turnTool = turnThinkingTools.find(
              (tool) => tool.id === result.tool_call_id,
            );
            if (turnTool) {
              patchTurnTool(result.tool_call_id, {
                status: resultStatus,
                result: result.content,
                durationMs: turnTool.durationMs ?? durationOf(turnTool),
              });
            } else {
              setThinkingTools([...turnThinkingTools]);
            }
            if (!isSilentDesktopVisionTool(result.name)) {
              setThinkingStages((current) =>
                applyStageEvent(current, {
                  key: `tool:${result.tool_call_id || result.name}`,
                  status: resultStatus,
                }),
              );
            }
            commitAssistantText(false);
          }
          toolRoundReasoning = assistantReasoning;
          // 每轮只回传当前 pending tool_calls 的结果；历史轮次由后端按消息 ID 读取。
          // 工具轮是严格屏障：本轮全部结果产生前，绝不发起下一轮请求或下一条任务。
          const finalizedRound = finalizeAgentToolRound({
            pendingCalls: pendingToolCalls,
            results,
            toolsForRequest,
          });
          toolResults = finalizedRound.toolResults;
          toolsForRequest = finalizedRound.toolsForRequest;
          // 本轮工具调用结束，续轮计数 +1（供 skill-distill 门禁用）
          usedToolRounds += 1;

          /*
           * 收尾闭环：模型调了 finish_turn 就等于这一轮说完了。
           *
           * 台词已经在上面从工具参数里取出来（finishSpeech），这里直接把它
           * 当作最终答复上屏并结束本回合——不再续一轮请求去"写总结"，
           * 也不再依赖模型在流式正文里自觉收住。
           */
          if (
            finishSpeech !== "" &&
            results.some((item) => item.name === FINISH_TURN_TOOL_NAME)
          ) {
            if (!storyMode) {
              commitAssistantText(false);
              assistantText = finishSpeech;
              visibleAssistantText = finishSpeech;
              streamingMessageId = conversationMessageBaseId + round * 1000;
              commitAssistantText(false, true, true);
            }
            break;
          }

          // 工具循环只做两件事：补进刚创建的工具，以及保留上一轮
          // load_capability 已展开的真实 schema。没有独立能力选择阶段。
          if (executionFirst) {
            toolsForRequest = appendSelfBuiltTools(toolsForRequest);
          } else {
            toolsForRequest = appendSelfBuiltTools(toolsForRequest);
            toolsForRequest = composeProgressiveToolset(
              toolsForRequest,
              round,
              requestTools,
            );
          }

          commitAssistantText(false);
        }

        finishComputerUseTask(conversationId, "done");
        // 自拍兜底：工具已经成功出图，但模型正文里没写 markdown 时补到最后一条回复。
        if (generatedSelfie) {
          const selfie = generatedSelfie;
          setConversations((current) =>
            current.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;
              const alreadyShown = selfie.fileName
                ? conversation.messages.some(
                    (message) =>
                      message.role !== "user" &&
                      dialogueMessageText(message).includes(selfie.fileName),
                  )
                : false;
              if (alreadyShown) return conversation;

              let index = -1;
              for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
                if (conversation.messages[i].role === "ai") {
                  index = i;
                  break;
                }
              }
              if (index < 0) return conversation;
              const target = conversation.messages[index];
              if (target.role !== "ai" || target.id < conversationMessageBaseId) {
                return conversation;
              }

              const messages = [...conversation.messages];
              messages[index] = {
                ...target,
                lines: [...target.lines, selfie.markdown],
              };
              return {
                ...conversation,
                messages,
                last: "[图片]",
              };
            }),
          );
        }

        if (!storyMode && finalReplyText.trim()) {
          if (isWechatConversation) void syncClientReplyToWechat(conversationId, finalReplyText.trim());
          // Hermes 事实提炼走后台队列：入队即返回，不阻塞对话收尾。
          // useDialogueChat 是主对话路径，之前只有 soul-distill，没有 Hermes 记忆。
          enqueueLearn(`用户：${text}\nAI：${finalReplyText.trim()}`, conversationId);
          // 经验沉淀门禁：多步任务跑完后打标记，给未来 UI 提示或模型自主沉淀用
          if (
            shouldDistillSkill({
              toolRounds: usedToolRounds,
              toolNames: [...usedToolNames],
              replyLength: finalReplyText.trim().length,
              userText: text,
            })
          ) {
            console.log(
              "[SkillDistill] 本轮任务满足沉淀条件，toolRounds:",
              usedToolRounds,
              "tools:",
              [...usedToolNames].join(","),
            );
          }
          if (agentName && !resumingInteraction && tickTurn(soulKey)) {
            void distillSoul(
              soulKey,
              `用户：${text}\nAI：${finalReplyText.trim()}`,
              {
                agentId: activeAgentId,
                conversationId,
              },
            );
          }
        }

        setThinking(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        setThinkingStages([]);
        setThinkingStartedAt(null);
        // 收尾时回扫这一轮改过的文件（脚本类工具不会自己回报）。
        void import("@/services/recent-file-changes").then((mod) =>
          mod.recordTurnFileChanges(conversationId, turnStartedAtRef.current),
        );
        // 最终回答已经完成，列表刷新和历史校正属于后台同步，不能阻塞
        // “生成中”状态结束，否则答案已出现但停止按钮仍会持续显示。
        void (async () => {
          try {
            // 列表刷新与当前会话历史校正互不依赖，并发拉取减少后台排队。
            const [response, synced] = await Promise.all([
              getConversations(1, 200),
              getConversationMessages(conversationId, { limit: 60 }),
            ]);
            mergeServerConversations(response.data?.data ?? []);

            const serverMessages = synced.data?.messages ?? [];
            if (serverMessages.length > 0) {
              const mappedMessages = toDialogueMessages(
                serverMessages,
                activeAgentId,
              );
              // 增量合并：不整体替换 messages，保留乐观消息与流式末尾消息。
              // 重发成功后，失败轮的旧回复会被服务端历史再次带回来，这里按
              // 失败校正时记下的签名过滤掉，保持「两条用户消息挨着 + 新回复」。
              const suppressed =
                suppressedFailedRepliesRef.current.get(conversationId);
              setConversations((current) =>
                current.map((conversation) =>
                  conversation.id === conversationId
                    ? {
                        ...conversation,
                        messages: mergeServerHistory(
                          conversation.messages,
                          mappedMessages,
                          suppressed,
                        ),
                      }
                    : conversation,
                ),
              );
              // 旧回复已处理完：若用户之后刷新/重开，历史里那条 ai 本来就在
              // user1 之前之外（没有新 user 夹着），可以正常显示。
              if (suppressed) {
                suppressedFailedRepliesRef.current.delete(conversationId);
              }
            }
          } catch {
            // 后台校正失败不能覆盖已经完成的正常回复。
          } finally {
            // 仅当用户仍停留在本次发送的会话时才切回。
            if (activeIdRef.current === startActiveId) {
              setActiveId(conversationId);
            }
          }
        })();
      } catch (error) {
        if (
          abortController.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        const errorMessage = error instanceof Error ? error.message : error;
        const fallback = serverAccepted ? "回复生成失败" : "消息发送失败";
        message.error(
          typeof errorMessage === "string" && errorMessage.trim()
            ? errorMessage
            : fallback,
        );
        if (serverAccepted) {
          finishInterruptedRound?.();
        }
        /*
         * 只有「服务端一次都没应答」才标成没送达。
         *
         * 已经收到 start 说明这次发言早已落库并被受理，失败发生在生成/执行
         * 途中（空闲超时、断流、上游报错）。这种情况再挂一个「没送达，点这里重试」，
         * 用户点下去等于把同一句话又发一遍，服务端那边却可能已经把这一轮跑完了——
         * 界面上就会出现「这句没送达」和它下面的完整回复同时存在。
         * 这里只提示错误本身，失败标记留给真正没送出去的情况。
         */
        if (!serverAccepted) {
          markUserMessageFailed(conversationId, text, true);
        }
        /*
         * 失败校正：确认这条用户消息是否真的在服务端历史里。
         *
         * - 在：只保留到这条为止，并把它之后由失败请求落库的回复摘掉
         *   （用户看到失败提示后大概率重发，补回的旧回复会夹在两条用户消息之间）；
         * - 不在：什么都不改，避免把服务端更早的历史盖掉。
         * 注意这里不再顺手把它标成 failed——是否失败由上面的 serverAccepted 决定，
         * 否则「已受理但中途断流」的轮次会被重新钉成没送达。
         */
        void (async () => {
          try {
            const synced = await getConversationMessages(conversationId, {
              limit: 60,
            });
            const serverMessages = synced.data?.messages ?? [];
            if (serverMessages.length === 0) return;
            const mappedMessages = toDialogueMessages(
              serverMessages,
              activeAgentId,
            );
            // 找到本轮用户消息在服务端历史里的位置，剔除它之后由失败请求
            // 落库的回复；更早轮次的回复保留。
            let lastUserIndex = -1;
            for (let i = mappedMessages.length - 1; i >= 0; i -= 1) {
              const m = mappedMessages[i];
              if (
                m.role === "user" &&
                (m.text.trim() === text.trim() ||
                  m.text.trim() === splitAttachmentMarkers(text).text.trim())
              ) {
                lastUserIndex = i;
                break;
              }
            }
            // 记下被剔除的旧回复签名：重发成功后拉历史时它还会回来，
            // 需要继续过滤，才能保持 user1 → user2 → 新回复的顺序。
            //
            // 只在「真的没送达」时才剔除：那种情况用户会重发同一句，
            // 补回的旧回复会夹在两条用户消息之间。已经受理的轮次恰恰相反——
            // 服务端很可能已经生成完了，这时候应该把回复显示出来，
            // 而不是把它藏掉，让用户误以为白等一场。
            if (lastUserIndex >= 0 && !serverAccepted) {
              const staleSignatures = new Set(
                mappedMessages
                  .slice(lastUserIndex + 1)
                  .filter((m) => m.role === "ai")
                  .map(dialogueMessageSignature),
              );
              if (staleSignatures.size > 0) {
                suppressedFailedRepliesRef.current.set(
                  conversationId,
                  staleSignatures,
                );
              }
            }
            const confirmedMessages =
              lastUserIndex >= 0
                ? serverAccepted
                  ? // 已经受理：原样采用服务端历史。若那边已经把回复写完落库，
                    // 这里就能把它补回时间线；没写完也不会凭空造内容。
                    mappedMessages
                  : mappedMessages
                      .filter(
                        (m, i) => i <= lastUserIndex || m.role !== "ai",
                      )
                      .map((m, i) =>
                        i === lastUserIndex && m.role === "user"
                          ? { ...m, failed: true }
                          : m,
                      )
                : mappedMessages;
            setConversations((current) =>
              current.map((conversation) =>
                conversation.id === conversationId
                  ? {
                      ...conversation,
                      messages: mergeServerHistory(
                        conversation.messages,
                        confirmedMessages,
                      ),
                    }
                  : conversation,
              ),
            );
          } catch {
            // 校正失败维持失败标记即可
          }
        })();
        if (editMessageId) {
          // 编辑请求失败时本地已经截断了旧回复；用服务端数据还原到真实状态。
          void getConversations(1, 200)
            .then((res) => mergeServerConversations(res.data?.data ?? []))
            .catch(() => undefined);
        }
      } finally {
        // 只清理本 conversationId 自己的请求。其他对话的请求可能仍在运行，
        // 不能因为它们同时存在就跳过自己的收尾。
        if (requestRegistryRef.current.get(requestKey) !== abortController) {
          return;
        }
        stopConversationStreaming();
        clearConversationThinking(conversationId);
        requestRegistryRef.current.release(requestKey, abortController);
        clearSending(conversationId);
        closeDesktopControlForConversation(conversationId);
        // 当前回复结束后，自动续发当前会话排队中的下一条。
        if (activeIdRef.current === conversationId) {
          drainQueue(conversationId);
        }
      }
    })();
  };

  /**
   * 恢复历史记录里的选择/审批：沿用原 tool_call_id 把卡片结果交回后端，
   * 不伪造一条新的用户请求。旧记录已经过期时由 InteractionCard 降级成新消息。
   */
  const resolvePersistedInteraction = (
    tool: ToolRecord,
    result: InteractionResult,
  ) => {
    const conversationId = activeIdRef.current;
    if (conversationId && requestRegistryRef.current.has(conversationId)) {
      message.warning("当前回复还在生成，请完成后再选择");
      return;
    }
    const request = buildRequestForTool({
      tool_call_id: tool.id,
      name: tool.name,
      arguments: tool.args,
    });
    if (
      !conversationId ||
      !request ||
      !isInteractionTool(tool.name) ||
      !tool.id
    ) {
      return;
    }

    const content = serializeInteractionResult(request, result);
    const status =
      result.cancelled || result.ok === false
        ? ("error" as const)
        : ("done" as const);
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              messages: conversation.messages.map((message) =>
                message.role === "ai" && message.tools
                  ? {
                      ...message,
                      tools: message.tools.map((item) =>
                        item.id === tool.id
                          ? { ...item, status, result: content }
                          : item,
                      ),
                    }
                  : message,
              ),
            }
          : conversation,
      ),
    );
    void send(undefined, [], [], [], {
      resumeInteraction: { tool, result },
    });
  };

  /**
   * 刷新打断后继续执行：把历史里被标成中断、但服务端仍在等结果的工具
   * 按原 tool_call_id / 参数再跑一遍，把结果作为 tool_results 续上整轮。
   *
   * 只由用户点「继续执行」触发——重跑可能有副作用，不能自动做。
   */
  const resumePendingTools = async (tools: ToolRecord[]) => {
    const conversationId = activeIdRef.current;
    if (!conversationId || tools.length === 0) return;
    if (requestRegistryRef.current.has(conversationId)) {
      message.warning("当前回复还在生成，完成后才能继续");
      return;
    }
    const results: ToolResultPayload[] = [];
    for (const tool of tools) {
      if (!tool.id) continue;
      // 本回合已经真正执行过的调用：直接复用当时的结果。
      // 中断只发生在「结果没送回服务端」，不在「没执行」——重跑写文件、
      // 桌面点击这类副作用动作等于把同一件事做两遍。
      const cached = executedToolResultsRef.current.get(tool.id);
      if (cached) {
        results.push({ ...cached });
        continue;
      }
      results.push(
        await executeAgentToolCall(
          {
            tool_call_id: tool.id,
            name: tool.name,
            arguments: tool.args || "{}",
          },
          {
            conversationId,
            agentId: activeAgentId,
            agentName: (active as { agentName?: string } | undefined)?.agentName,
            agentAvatar:
              (active as { agentAvatarUrl?: string } | undefined)
                ?.agentAvatarUrl ||
              (active as { agentAvatar?: string } | undefined)?.agentAvatar,
            isGroup: active?.type === "group",
            userText: "",
            historyImages: collectHistoryReferenceImages(active?.messages ?? []),
            supportsInteraction: true,
          },
        ),
      );
    }
    if (results.length === 0) return;
    // 本地先切回执行中；服务端历史回来后由 mergeServerHistory 用真实状态校正。
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              messages: conversation.messages.map((item) =>
                item.role === "ai" && item.tools
                  ? {
                      ...item,
                      tools: item.tools.map((tool) =>
                        tools.some((target) => target.id === tool.id)
                          ? {
                              ...tool,
                              status: "running" as const,
                              result: undefined,
                            }
                          : tool,
                      ),
                    }
                  : item,
              ),
            }
          : conversation,
      ),
    );
    void send(undefined, [], [], [], { resumeToolResults: results });
  };

  // 让队列续发始终使用最新一次渲染的 send 闭包（activeId/工具集等）。
  sendRef.current = send;

  /**
   * 编辑一条已发送的用户消息：更新内容、删除其后的回复并重新生成。
   * 复用 send() 的完整流程，避免两套流式逻辑出现差异。
   */
  const editMessage = (messageId: number, text: string) => {
    const value = text.trim();
    if (!value) return;
    void send(value, [], [], [], { editMessageId: messageId });
  };

  const stop = (options: { drainQueue?: boolean } = {}) => {
    // 只允许停止「当前会话」的请求；切到别的会话时不能把后台会话 abort 掉。
    const stoppedId = activeIdRef.current;
    const controller = stoppedId
      ? requestRegistryRef.current.get(stoppedId)
      : undefined;
    if (!stoppedId || !controller) return;
    requestRegistryRef.current.abort(stoppedId);
    void window.terminalTools?.cancel?.();
    clearSending(stoppedId);
    // 中止是「立即生效」：不等被中止的请求自己走完 finally，
    // 否则气泡会一直转圈，而且旧流的 finally 会和新一次发送抢状态。
    desktopTasksRef.current.delete(stoppedId);
    persistDesktopTasks(desktopTasksRef.current);
    void window.desktopControl?.stop().catch(() => undefined);
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === stoppedId
          ? {
              ...conversation,
              messages: endDialogueStreaming(conversation.messages),
            }
          : conversation,
      ),
    );
    clearConversationThinking(stoppedId);
    // 默认停止后继续下一条；插队发送会显式关闭自动续发，先移除目标再单独发送。
    if (options.drainQueue !== false) {
      drainQueue(stoppedId);
    }
  };

  const updateQueuedMessage = (id: string, text: string) => {
    const target = queuedRef.current.find((entry) => entry.id === id);
    if (target?.insertedMessageId !== undefined) {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === target.conversationId
            ? {
                ...conversation,
                messages: conversation.messages.map((item) =>
                  item.id === target.insertedMessageId &&
                  item.role === "user"
                    ? { ...item, text }
                    : item,
                ),
              }
            : conversation,
        ),
      );
    }
    queuedRef.current = queuedRef.current.map((entry) =>
      entry.id === id ? { ...entry, text } : entry,
    );
    syncQueuedView();
  };

  const removeQueuedMessage = (id: string) => {
    const target = queuedRef.current.find((entry) => entry.id === id);
    if (target?.insertedMessageId !== undefined) {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === target.conversationId
            ? {
                ...conversation,
                messages: conversation.messages.filter(
                  (item) => item.id !== target.insertedMessageId,
                ),
              }
            : conversation,
        ),
      );
    }
    queuedRef.current = queuedRef.current.filter((entry) => entry.id !== id);
    syncQueuedView();
  };

  const sendQueuedMessageNow = (id: string) => {
    const index = queuedRef.current.findIndex((entry) => entry.id === id);
    if (index < 0) return;
    const [target] = queuedRef.current.splice(index, 1);
    syncQueuedView();
    if (!target) return;

    const start = () =>
      sendRef.current?.(
        target.text,
        target.attachments,
        target.skillIds,
        target.contextBindings,
        {
          fromQueue: true,
          skipOptimisticUser: target.insertedMessageId !== undefined,
        },
      );

    const activeConversationId = activeIdRef.current;
    if (
      activeConversationId &&
      requestRegistryRef.current.has(activeConversationId)
    ) {
      stop({ drainQueue: false });
      // Give AbortController and tool cancellation one turn to settle before
      // starting the intercepted message, keeping the single-stream barrier.
      window.setTimeout(() => void start(), 120);
      return;
    }
    void start();
  };

  const clearQueuedMessages = () => {
    const insertedIds = new Set(
      queuedRef.current
        .filter(
          (entry) =>
            entry.conversationId === activeIdRef.current &&
            entry.insertedMessageId !== undefined,
        )
        .map((entry) => entry.insertedMessageId!),
    );
    if (insertedIds.size > 0) {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === activeIdRef.current
            ? {
                ...conversation,
                messages: conversation.messages.filter(
                  (item) => !insertedIds.has(item.id as number),
                ),
              }
            : conversation,
        ),
      );
    }
    queuedRef.current = queuedRef.current.filter(
      (entry) => entry.conversationId !== activeIdRef.current,
    );
    syncQueuedView();
  };

  /**
   * 重发一条「没送达」的用户消息。
   *
   * 做法和常见对话产品一致：保留这条消息原地重发，成功后由服务端消息按文本
   * 替换掉（mergeNewerDialogueMessages 认负 id 的用户气泡），不再插一条新气泡。
   * 之前直接调 send()，会额外生成一条乐观消息，同一段内容在时间线上出现两份。
   */
  const retryUserMessage = (messageId: number, text: string) => {
    const conversationId = activeIdRef.current
    if (!conversationId) return
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id !== conversationId
          ? conversation
          : {
            ...conversation,
            messages: conversation.messages.map((message) =>
              message.id === messageId ? { ...message, failed: false } : message,
            ),
          },
      ),
    )
    void send(text, [], [], [], { skipOptimisticUser: true })
  }

  /** 重发时原消息被替换成附件消息，就把那条失败气泡直接摘掉。 */
  const dropFailedMessage = (messageId: number) => {
    const conversationId = activeIdRef.current
    if (!conversationId) return
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id !== conversationId
          ? conversation
          : {
            ...conversation,
            messages: conversation.messages.filter(
              (message) => message.id !== messageId,
            ),
          },
      ),
    )
  }

  const recordVoiceCallEnd = useCallback(
    async (conversationId: string, durationSeconds: number) => {
      const seconds = Math.max(0, Math.floor(durationSeconds))
      const formatDuration = (value: number) => {
        const hours = Math.floor(value / 3600)
        const minutes = Math.floor((value % 3600) / 60)
        const rest = value % 60
        const pad = (part: number) => String(part).padStart(2, "0")
        return hours > 0
          ? `${hours}:${pad(minutes)}:${pad(rest)}`
          : `${pad(minutes)}:${pad(rest)}`
      }

      try {
        const result = await persistVoiceCallEnd(conversationId, seconds)
        if (result.status === 200 && result.data) {
          const notice = result.data
          setConversations((current) =>
            current.map((conversation) => {
              if (conversation.id !== conversationId) return conversation
              if (
                conversation.messages.some(
                  (message) => message.id === notice.id,
                )
              ) {
                return conversation
              }
              return {
                ...conversation,
                last: "[语音通话]",
                messages: [
                  ...conversation.messages,
                  {
                    id: notice.id,
                    key: `voice-call-${notice.id}`,
                    role: "ai" as const,
                    agentId: conversation.agentId,
                    charId: conversation.charId,
                    voiceCall: true,
                    lines: [
                      notice.content || `语音通话挂断 ${formatDuration(seconds)}`,
                    ],
                    timestamp: Date.now(),
                  },
                ],
              }
            }),
          )
        }
      } catch (error) {
        console.warn("record voice call end failed", error)
      }
    },
    [setConversations],
  )

  return {
    send,
    retryUserMessage,
    dropFailedMessage,
    editMessage,
    stop,
    isSending: isSendingVisual,
    waitingForInteraction,
    sendingConversationIds: sendingIds,
    waitingInteractionIds,
    resolvePersistedInteraction,
    resumePendingTools,
    queuedMessages,
    updateQueuedMessage,
    removeQueuedMessage,
    sendQueuedMessageNow,
    clearQueuedMessages,
    recordVoiceCallEnd,
    /** 服务端虚拟生命快照（关系阶段/心情），用于页头展示 */
    personaSnapshot,
    // 生成态绑定到发起它的会话，切换会话时自动隐藏，避免旧会话动画残留。
    thinking: hasActiveConversationStatus
      ? activeThinking?.character ?? null
      : null,
    thinkingReasoning: hasActiveConversationStatus
      ? activeThinking?.reasoning ?? ""
      : "",
    thinkingTools: activeThinkingTools,
    thinkingStages: hasActiveConversationStatus
      ? activeThinking?.stages ?? []
      : [],
    thinkingStartedAt: hasActiveConversationStatus
      ? activeThinking?.startedAt ?? null
      : null,
    followSignal,
  };
}
