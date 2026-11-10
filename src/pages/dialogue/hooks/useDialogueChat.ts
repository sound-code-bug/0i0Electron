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
  getConversations,
  parseSSEStream,
  streamChat,
  type Conversation,
  type HomeContextBinding,
  type ToolResultPayload,
} from "@/services/api/client-chat";
import {
  executeAgentTool,
} from "@/services/agent-tools";
import { getDialogueToolDefs, markToolGroupUsed } from "@/services/dialogue-toolset";
import { setVisibleBrowserAllowed } from "@/services/browser-tools";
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
} from "../data";
import { buildOutgoingMessage, splitAttachmentMarkers } from "../utils/composer";
import {
  applyStoryState,
  buildStoryMessages,
  dialogueMessageText,
  endDialogueStreaming,
  toDialogueReplyLines,
} from "../utils/dialogue-data";
import { toRunningRecord } from "../utils/sse-reducer";
import { createDsmlStreamFilter, splitDsmlText } from "@/utils/dsml";
import { extractToolHistoryReply } from "../utils/tool-history";
import {
  applyStageEvent,
  createPreviewStages,
  describeToolActivity,
  stageKeyForRound,
  stagesFromStart,
} from "../utils/process-stage";
import type { ProcessStage, ToolRecord } from "../types";
import {
  compactToolResultContent,
  MAX_IDENTICAL_TOOL_CALLS,
  MAX_TOOL_ROUNDS,
  repeatedToolCallResult,
  toolCallSignature,
} from "../utils/tool-loop";
import { useAuthStore } from "@/stores/authStore";
import { getClientRuntimeContext } from "@/services/client-context";
import {
  agentSoulKey,
  loadAgentMemory,
} from "@/services/agent-memory";
import { distillSoul, tickTurn } from "@/services/soul-distill";
import {
  captureCameraSessionFrame,
  getCameraSessionSnapshot,
} from "@/services/camera-session";
import { loadLocalMemoryContext } from "@/services/local-memory-context";
import { loadIdentityContext } from "@/services/skill-runtime";

interface QueuedDialogueMessage {
  id: string;
  conversationId: string;
  text: string;
  attachments: ComposerAttachment[];
  skillIds: number[];
  contextBindings: HomeContextBinding[];
  createdAt: number;
}

/** 队列面板只需要展示这些字段，附件只给数量。 */
export interface QueuedMessagePreview {
  id: string;
  text: string;
  createdAt: number;
  attachmentCount: number;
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
}: UseDialogueChatOptions) {
  const [thinking, setThinking] = useState<DialogueCharacterId | null>(null);
  const [thinkingConversationId, setThinkingConversationId] = useState<
    string | null
  >(null);
  const [thinkingReasoning, setThinkingReasoning] = useState("");
  const [thinkingTools, setThinkingTools] = useState<ToolRecord[]>([]);
  // 生成过程时间线：准备阶段 → 思考 → 组织回复 → 工具 → 检查内容
  const [thinkingStages, setThinkingStages] = useState<ProcessStage[]>([]);
  const [thinkingStartedAt, setThinkingStartedAt] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [queuedMessages, setQueuedMessages] = useState<QueuedMessagePreview[]>([]);
  const [followSignal, setFollowSignal] = useState(0);
  /** 服务端虚拟生命快照：关系阶段 / 心情 / 可用性（只用于展示） */
  const [personaSnapshot, setPersonaSnapshot] = useState<{
    stage?: string;
    mood?: string;
    availability?: string;
  } | null>(null);
  const optimisticMessageIdRef = useRef(-1);
  /** 当前会话的虚拟生命开关，发送/排队时始终读取最新值 */
  const lifeEnabledRef = useRef(lifeEnabled);
  lifeEnabledRef.current = lifeEnabled;
  // 防重入：AI 回复生成期间拦截重复发送，避免并发 SSE 连接
  const isSendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef(activeId);
  const queuedRef = useRef<QueuedDialogueMessage[]>([]);
  const drainingRef = useRef(false);
  const sendRef = useRef<
    | ((
        textArg?: string,
        attachments?: ComposerAttachment[],
        skillIds?: number[],
        contextBindings?: HomeContextBinding[],
        options?: { editMessageId?: number; fromQueue?: boolean },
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
        })),
    );
  }, []);

  /** 生成结束/停止后，自动发送当前会话排队中的下一条。 */
  const drainQueue = useCallback(() => {
    if (drainingRef.current || isSendingRef.current) return;
    const index = queuedRef.current.findIndex(
      (entry) => entry.conversationId === activeIdRef.current,
    );
    if (index < 0) return;
    const [next] = queuedRef.current.splice(index, 1);
    syncQueuedView();
    if (!next) return;
    drainingRef.current = true;
    window.setTimeout(() => {
      drainingRef.current = false;
      void sendRef.current?.(
        next.text,
        next.attachments,
        next.skillIds,
        next.contextBindings,
        { fromQueue: true },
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
    if (!isSendingRef.current) drainQueue();
  }, [activeId, drainQueue, syncQueuedView]);

  useEffect(() => {
    const handleProactive = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          id?: number | string;
          content?: string;
          conversationUuid?: string;
          triggerType?: string;
        }>
      ).detail;
      const id = Number(detail?.id);
      const content = String(detail?.content ?? "").trim();
      const conversationId = String(detail?.conversationUuid ?? "").trim();
      if (!Number.isFinite(id) || !content || !conversationId) return;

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
    };

    window.addEventListener("proactive-message", handleProactive);
    return () => window.removeEventListener("proactive-message", handleProactive);
  }, [activeAgentId, setConversations, speaking]);

  const send = async (
    textArg?: string,
    attachments: ComposerAttachment[] = [],
    skillIds: number[] = [],
    contextBindings: HomeContextBinding[] = [],
    options: { editMessageId?: number; fromQueue?: boolean } = {},
  ) => {
    const editMessageId = options.editMessageId;
    // 非图片附件已在输入框内上传完成，这里只传文件 ID；图片走 images 字段。
    const attachmentNames = attachments
      .filter((item) => !item.isImage)
      .map((item) => item.name)
      .join("、");
    const fileIds = collectAttachmentFileIds(attachments);
    const localFiles = collectAttachmentLocalFiles(attachments);
    const text = buildOutgoingMessage(textArg ?? "", attachmentNames);
    // 正文里的附件标记只发给后端，气泡里用纯文本 + attachments 字段展示，避免重复。
    const displayText = splitAttachmentMarkers(text).text;
    if (!text && attachments.length === 0) return;

    // 这一轮允不允许弹出可见浏览器：只有明确说「打开/给我看/你操作」才允许。
    // 不给"网页/链接"这类普通提及放行，否则模型又会自己开窗口。
    setVisibleBrowserAllowed(
      /(打开|启动)(一下)?(浏览器|网页|网站|B站|哔哩哔哩|bilibili|youtube|油管|淘宝|京东|知乎|微博|小红书|豆瓣|贴吧)|给我看(一下)?[^。！？\n]{0,10}(网页|页面|链接|网站)|我要看[^。！？\n]{0,10}(网页|页面|链接|网站)|在浏览器(里|中)(打开|看)|你(来)?操作(一下)?[^。！？\n]{0,6}(网站|网页)|(打开|访问)[^。！？\n]{0,8}https?:\/\//i.test(
        text,
      ),
    );

    if (!getClientToken()) {
      message.warning("请先登录后再发送消息");
      return;
    }

    if (isSendingRef.current) {
      // 生成中：普通消息进入队列，等当前回复结束后按顺序自动发送。
      // 编辑请求与队列自身的续发不能被再次排队。
      if (options.editMessageId || options.fromQueue) return;
      const entry: QueuedDialogueMessage = {
        id: `queued-${Date.now()}-${queuedRef.current.length}`,
        conversationId: activeIdRef.current,
        text: textArg ?? "",
        attachments,
        skillIds,
        contextBindings,
        createdAt: Date.now(),
      };
      queuedRef.current = [...queuedRef.current, entry];
      syncQueuedView();
      return;
    }
    isSendingRef.current = true;
    setIsSending(true);
    const abortController = new AbortController();
    abortRef.current = abortController;

    let images: string[] = [];
    try {
      if (attachments.some((item) => item.isImage)) {
        images = await resolveAttachmentImages(attachments);
      }
    } catch (error) {
      isSendingRef.current = false;
      setIsSending(false);
      message.error(
        error instanceof Error ? error.message : "图片附件处理失败",
      );
      return;
    }

    let conversationKeyframe: string | undefined;
    if (getCameraSessionSnapshot().status === "active") {
      try {
        const frame = await captureCameraSessionFrame();
        if (frame?.changed) conversationKeyframe = frame.imageDataUrl;
      } catch {
        // 视觉会话失败不能阻塞普通文字聊天
      }
    }

    let clientSoul = "";
    if (agentName) {
      const soul = await loadAgentMemory(soulKey).catch(() => null);
      clientSoul =
        soul?.content
          ?.replace(/<!--[\s\S]*?-->/g, "")
          .trim() || "";
    }

    let conversationId = activeId;
    const startActiveId = activeId;
    const storyMode = active?.type === "story";
    if (!conversationId) {
      try {
        conversationId = (await ensurePendingConversation()) || "";
      } catch (error) {
        isSendingRef.current = false;
        setIsSending(false);
        message.error(error instanceof Error ? error.message : "创建会话失败");
        return;
      }
    }
    if (!conversationId) {
      isSendingRef.current = false;
      setIsSending(false);
      message.warning("请先选择会话或从角色广场进入对话");
      return;
    }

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
              id: optimisticMessageIdRef.current--,
              role: "user",
              text: displayText,
              timestamp: Date.now(),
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
    setFollowSignal((value) => value + 1);
    setThinking(speaking);
    setThinkingConversationId(conversationId);
    setThinkingReasoning("");
    setThinkingTools([]);
    setThinkingStages(createPreviewStages());
    setThinkingStartedAt(Date.now());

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

    void (async () => {
      try {
        const requestTools = storyMode
          ? []
          : getDialogueToolDefs(activeAgentId, text);
        let toolResults: ToolResultPayload[] = [];
        let toolRoundReasoning = "";
        let forceFinal = false;
        /** 连续多少轮工具结果全部失败（用于提前收尾，避免模型不停重试） */
        let failedToolRounds = 0;
        const toolAttempts = new Map<string, number>();
        let lastToolSignature = "";
        // 摄像头等客户端工具产生的图片，在下一次模型请求中作为多模态输入发送。
        const pendingCameraImages: string[] = [];

        let finalReplyText = "";
        // 本地记忆上下文与工具轮无关：一次发送只读一次，避免每个工具轮都
        // 重新扫描整个记忆库（笔记多的时候这一步本身就要几百毫秒）。
        const clientMemoryContext = await loadLocalMemoryContext(text);
        // 虚拟生命开关按会话独立配置
        const lifeEnabledNow = lifeEnabledRef.current;
        // 身份状态：每轮自动带上，不需要用户提醒
        const identityContext = lifeEnabledNow ? await loadIdentityContext() : "";
        for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round += 1) {
          // 每次请求使用独立气泡，保留工具轮次里的文字、思考和工具状态，
          // 不能复用并清空上一条消息，否则中间内容会全部消失。
          streamingMessageId = conversationMessageBaseId + round * 1000;
          const roundTimestamp = Date.now();

          let assistantText = "";
          let assistantReasoning = "";
          let visibleAssistantText = "";
          let chargedPoints = 0;
          let remainingPoints: number | undefined;
          let pendingAssistantText = "";
          let streamTimer: number | null = null;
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
          const roundTools: ToolRecord[] = [];
          // 实时活动区只承载当前轮。上一轮已经由消息气泡保存，不能让它的
          // 思考和工具在下一轮的等待阶段再次出现。
          let accumulatedReasoning = "";
          const roundThinkingTools: ToolRecord[] = [];
          setThinkingReasoning("");
          setThinkingTools([]);
          // 只有本轮的第一轮才显示占位计划；工具续轮沿用上一轮的过程行等 start 替换，
          // 否则每一轮都会先闪一下「理解消息 / 整理上下文 / 组织回复」。
          if (round === 0) {
            setThinkingStages(createPreviewStages());
            setThinkingStartedAt(Date.now());
          }
          let memoryUsed = 0;

          const commitAssistantText = (streaming: boolean, force = false) => {
            // 剧情模式的正文由 story_narration / story_dialogue_* 事件负责渲染，
            // 普通 chunk 文本默认不落成气泡。但后端在风控拦截时会走普通 chunk
            // 分支且不发任何 story_* 事件，此时必须放行，否则用户只会看到空气泡。
            if (storyMode && !force) return;
            // 模型若复述工具日志，只把「本轮答复：」之后的台词放进气泡。
            const text = extractToolHistoryReply(
              visibleAssistantText || assistantText,
            );
            // 不再因为「只有推理文本」就创建气泡（推理过程不展示）
            if (!text && roundTools.length === 0) {
              return;
            }
            // 思考过程：推理始终记录到消息上（是否展示由页面按思考模式决定），
            // 流式期间交给实时面板展示，收尾时才挂到气泡上，
            // 避免同一段推理在面板和气泡里各出现一次。
            const messageReasoning =
              !streaming && assistantReasoning
                ? assistantReasoning
                : undefined;
            setConversations((current) =>
              current.map((conversation) => {
                if (conversation.id !== conversationId) return conversation;
                const messages = [...conversation.messages];
                const aiMessage = {
                  id: streamingMessageId,
                  role: "ai" as const,
                  agentId: activeAgentId,
                  charId: speaking,
                  timestamp: roundTimestamp,
                  // 每一轮只显示本轮文字，避免工具续传时把旧回复再次并入下一轮。
                  lines: toDialogueReplyLines(text),
                  reasoning: messageReasoning,
                  tools: roundTools.length
                    ? roundTools.map((tool) => ({ ...tool }))
                    : undefined,
                  streaming,
                  memoryUsed: memoryUsed > 0 ? memoryUsed : undefined,
                  pointsConsumed: chargedPoints > 0 ? chargedPoints : undefined,
                  remainingPoints,
                };
                const last = messages[messages.length - 1];
                if (last?.role === "ai" && last.id === aiMessage.id) {
                  messages[messages.length - 1] = aiMessage;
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

          const { stream, response } = await streamChat(
            {
              conversationUuid: conversationId,
              message: text,
              ...(round === 0 && editMessageId ? { editMessageId } : {}),
              stream: streamMode,
              splitReply: true,
              images:
                round === 0
                  ? [
                      ...images,
                      ...(conversationKeyframe
                        ? [conversationKeyframe]
                        : []),
                    ].slice(0, 4)
                  : pendingCameraImages.splice(0, 4),
              fileIds: round === 0 && fileIds.length ? fileIds : undefined,
              localFiles:
                localFiles.length ? localFiles : undefined,
              // 只有用户打开「思考模式」才请求推理；只开流式对话时不做思考
              thinkingMode: thinkingMode ? "enabled" : "disabled",
              skillIds,
              skillAutoMatch: skillIds.length === 0,
              contextBindings:
                round === 0 && contextBindings.length
                  ? contextBindings
                  : undefined,
              tools:
                requestTools.length && !forceFinal ? requestTools : undefined,
              toolResults: toolResults.length ? toolResults : undefined,
              assistantReasoningContent: toolRoundReasoning || undefined,
              clientContext: getClientRuntimeContext(),
              clientSoul: clientSoul || undefined,
              clientMemoryContext: clientMemoryContext || undefined,
              identityContext: identityContext || undefined,
              virtualLifeEnabled: lifeEnabledNow,
            },
            abortController.signal,
          );

          if (streamMode) {
            await parseSSEStream(
              stream,
              (event, payload) => {
                if (event === "start") {
                  // 首包到达：把后端的准备阶段合并进已有时间线。
                  // 首轮会把占位计划收尾；工具轮只追加本轮「思考」行，不重置整条列表。
                  setThinkingStages((current) =>
                    stagesFromStart(payload, Date.now(), round, current),
                  );
                }
                if (event === "stage") {
                  const rawKey = String(payload.key ?? "");
                  const key = rawKey
                    ? stageKeyForRound(rawKey, round)
                    : rawKey;
                  setThinkingStages((current) =>
                    applyStageEvent(
                      current,
                      key === rawKey ? payload : { ...payload, key },
                    ),
                  );
                }
                if (event.startsWith("story_") || event === "story") {
                  setThinking(null);
                  setThinkingConversationId(null);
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
                  // 后端扣费结果：本轮消耗 + 剩余积分
                  const charged = Number(payload.points_consumed ?? 0);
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
                  if (charged > 0) {
                    chargedPoints = charged;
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
                    setPersonaSnapshot({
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
                    });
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
                  const visibleChunk = dsmlFilter.push(payload.content);
                  if (visibleChunk !== "") {
                    assistantText += visibleChunk;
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
                            label: "正在组织回复…",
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
                  // 用过的工具组在本次会话里保持可用：
                  // 否则「打开它」「再试一次」这类追问会丢掉桌面/终端工具。
                  markToolGroupUsed(toolCall.name);
                  // 同一次调用可能被重复下发（重试 / 事件重放）：按 id 去重，
                  // 否则同一个审批卡片会在气泡里渲染两三遍。
                  if (
                    !roundTools.some((tool) => tool.id === toolCall.tool_call_id)
                  ) {
                    pendingToolCalls.push(toolCall);
                    const record = toRunningRecord({
                      ...toolCall,
                      content: "",
                    });
                    roundTools.push(record);
                    roundThinkingTools.push({ ...record });
                    setThinkingTools([...roundThinkingTools]);
                    // 工具是过程时间线里的一行，带具体目标（搜索词 / 命令 / 文件名）。
                    setThinkingStages((current) =>
                      applyStageEvent(current, {
                        key: `tool:${record.id || record.name}`,
                        label:
                          record.label ?? describeToolActivity(record.name),
                        status: "active",
                      }),
                    );
                  }
                }
                if (event === "error") {
                  streamError = String(payload.message ?? "流式对话失败");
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
              const record = toRunningRecord({
                ...toolCall,
                content: "",
              });
              roundTools.push(record);
              roundThinkingTools.push({ ...record });
              setThinkingTools([...roundThinkingTools]);
            }
          }

          // 流结束：交出被扣住的尾部正文，并把 DSML 文本工具调用升级成真正的工具调用。
          // 后端新版本已经解析过一遍；这里保证老后端 / 代理改写时也不会把标记显示成气泡。
          const dsmlTail = dsmlFilter.flush();
          if (dsmlTail !== "") {
            assistantText += dsmlTail;
            queueAssistantText(dsmlTail);
          }
          let dsmlCalls = dsmlFilter.takeCalls();
          if (dsmlCalls.length === 0 && assistantText.includes("<||DSML||")) {
            const split = splitDsmlText(assistantText);
            assistantText = split.text;
            dsmlCalls = split.calls;
          }
          for (const call of dsmlCalls) {
            if (pendingToolCalls.some((item) => item.tool_call_id === call.tool_call_id)) {
              continue;
            }
            pendingToolCalls.push(call);
            const record = toRunningRecord({ ...call, content: "" });
            roundTools.push(record);
            roundThinkingTools.push({ ...record });
            setThinkingTools([...roundThinkingTools]);
            setThinkingStages((current) =>
              applyStageEvent(current, {
                key: `tool:${record.id || record.name}`,
                label: record.label ?? describeToolActivity(record.name),
                status: "active",
              }),
            );
          }

          await flushAssistantText();
          if (streamError) {
            throw new Error(streamError);
          }

          // 只看有没有实际工具调用。即使 awaiting_tools 事件在弱网/代理下丢失，
          // 也不能把已经收到的 tool_call 丢掉——否则服务端会留下永远不完成的工具轮。
          if (pendingToolCalls.length === 0) {
            finalReplyText = extractToolHistoryReply(assistantText).trim();
            // 剧情模式若整轮没收到任何 story_* 内容（典型是风控拦截只回了普通
            // chunk），强制把正文落成普通气泡，否则用户只会看到一个空气泡。
            commitAssistantText(
              false,
              storyMode &&
                !storyContentRendered &&
                Boolean(assistantText.trim()),
            );
            setThinking(null);
            setThinkingConversationId(null);
            break;
          }
          if (forceFinal) {
            finalReplyText = extractToolHistoryReply(assistantText).trim();
            commitAssistantText(false);
            break;
          }

          // 工具调用轮先固定为独立消息，后续结果只更新这一轮自己的工具卡片。
          commitAssistantText(false);
          // 工具轮已落成消息；清掉实时副本，等下一轮推理真正开始再展示。
          setThinkingReasoning("");
          setThinkingTools([]);

          if (round >= MAX_TOOL_ROUNDS) {
            toolRoundReasoning = assistantReasoning;
            const exhaustedResults = pendingToolCalls.map((call) => ({
              tool_call_id: call.tool_call_id,
              name: call.name,
              arguments: call.arguments,
              content: JSON.stringify({
                ok: false,
                error:
                  "工具调用轮次已达上限，已停止继续调用。请立即基于已有结果给出最终答复。",
              }),
            }));
            toolResults = [...toolResults, ...exhaustedResults];
            for (const result of exhaustedResults) {
              const index = roundTools.findIndex(
                (tool) => tool.id === result.tool_call_id,
              );
              if (index >= 0) {
                roundTools[index] = {
                  ...roundTools[index],
                  status: "error",
                  result: result.content,
                };
              }
            }
            const roundIndexById = new Map(
              exhaustedResults.map((result) => [
                result.tool_call_id,
                result.content,
              ]),
            );
            for (let index = 0; index < roundThinkingTools.length; index += 1) {
              const result = roundIndexById.get(roundThinkingTools[index].id);
              if (result !== undefined) {
                roundThinkingTools[index] = {
                  ...roundThinkingTools[index],
                  status: "error",
                  result,
                };
              }
            }
            setThinkingTools([...roundThinkingTools]);
            setThinkingStages((current) =>
              exhaustedResults.reduce(
                (stages, result) =>
                  applyStageEvent(stages, {
                    key: `tool:${result.tool_call_id || result.name}`,
                    status: "error",
                  }),
                current,
              ),
            );
            commitAssistantText(false);
            forceFinal = true;
            continue;
          }

          const results: ToolResultPayload[] = [];
          for (const call of pendingToolCalls) {
            const signature = toolCallSignature(call);
            if (signature !== lastToolSignature) {
              toolAttempts.clear();
              lastToolSignature = signature;
            }
            const attempts = (toolAttempts.get(signature) ?? 0) + 1;
            toolAttempts.set(signature, attempts);
            if (attempts > MAX_IDENTICAL_TOOL_CALLS) {
              const repeated = repeatedToolCallResult(call);
              results.push(repeated);
              const index = roundTools.findIndex(
                (tool) => tool.id === repeated.tool_call_id,
              );
              if (index >= 0) {
                roundTools[index] = {
                  ...roundTools[index],
                  status: "error",
                  result: repeated.content,
                };
              }
              const thinkingIndex = roundThinkingTools.findIndex(
                (tool) => tool.id === repeated.tool_call_id,
              );
              if (thinkingIndex >= 0) {
                roundThinkingTools[thinkingIndex] = {
                  ...roundThinkingTools[thinkingIndex],
                  status: "error",
                  result: repeated.content,
                };
              }
              setThinkingTools([...roundThinkingTools]);
              setThinkingStages((current) =>
                applyStageEvent(current, {
                  key: `tool:${repeated.tool_call_id || repeated.name}`,
                  status: "error",
                }),
              );
              commitAssistantText(false);
              continue;
            }

            const result = await executeAgentTool(call, {
              conversationId,
              agentId: activeAgentId,
              agentName: (active as { agentName?: string } | undefined)?.agentName,
              agentAvatar:
                (active as { agentAvatarUrl?: string } | undefined)?.agentAvatarUrl ||
                (active as { agentAvatar?: string } | undefined)?.agentAvatar,
              signal: abortController.signal,
              supportsInteraction: true,
            });
            // 回传模型的工具结果做压缩：网页正文/搜索结果只保留前段，
            // 否则下一轮会把几万字的页面重新塞进 prompt。
            results.push({
              ...result,
              content: compactToolResultContent(result.content),
            });
            for (const image of result.clientImages ?? []) {
              if (pendingCameraImages.length >= 4) break;
              pendingCameraImages.push(image);
            }
            const index = roundTools.findIndex(
              (tool) => tool.id === result.tool_call_id,
            );
            if (index >= 0) {
              roundTools[index] = {
                ...roundTools[index],
                status: "done",
                result: result.content,
              };
            }
            const thinkingIndex = roundThinkingTools.findIndex(
              (tool) => tool.id === result.tool_call_id,
            );
            if (thinkingIndex >= 0) {
              roundThinkingTools[thinkingIndex] = {
                ...roundThinkingTools[thinkingIndex],
                status: "done",
                result: result.content,
              };
            }
            setThinkingTools([...roundThinkingTools]);
            setThinkingStages((current) =>
              applyStageEvent(current, {
                key: `tool:${result.tool_call_id || result.name}`,
                status: "done",
              }),
            );
            commitAssistantText(false);
          }
          toolRoundReasoning = assistantReasoning;
          // 每轮只回传当前 pending tool_calls 的结果；历史轮次由后端按消息 ID 读取。
          toolResults = results;

          // 连续多轮工具全部失败时不要再让模型换参数重试：
          // 典型场景是结果始终没回传，模型会一直重试同一个动作。
          const allFailed =
            results.length > 0 &&
            results.every((item) => {
              try {
                const parsed = JSON.parse(item.content) as { ok?: unknown };
                return parsed?.ok === false;
              } catch {
                return true;
              }
            });
          failedToolRounds = allFailed ? failedToolRounds + 1 : 0;
          if (failedToolRounds >= 3) {
            forceFinal = true;
          }
          commitAssistantText(false);
        }

        if (!storyMode && finalReplyText.trim()) {
          void syncClientReplyToWechat(conversationId, finalReplyText.trim());
          if (agentName && tickTurn(soulKey)) {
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
        setThinkingConversationId(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        setThinkingStages([]);
        setThinkingStartedAt(null);
        const response = await getConversations(1, 200);
        mergeServerConversations(response.data?.data ?? []);
        // 仅当用户仍停留在本次发送的会话时才切回，避免把已切换会话的用户拉回旧会话
        if (activeIdRef.current === startActiveId) {
          setActiveId(conversationId);
        }
      } catch (error) {
        if (
          abortController.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        message.error(error instanceof Error ? error.message : "消息发送失败");
        if (editMessageId) {
          // 编辑请求失败时本地已经截断了旧回复；用服务端数据还原到真实状态。
          void getConversations(1, 200)
            .then((res) => mergeServerConversations(res.data?.data ?? []))
            .catch(() => undefined);
        }
      } finally {
        // 这次发送可能已经被 stop() 或下一次发送接管：abortRef 不再指向自己时，
        // 清理会把新流的生成态一起关掉（并放开 isSending，导致两条流并发）。
        // 不依赖成功/失败分支各自清理，保证任何退出路径都不会遗留生成态。
        if (abortRef.current !== abortController) return;
        stopConversationStreaming();
        setThinking(null);
        setThinkingConversationId(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        setThinkingStages([]);
        setThinkingStartedAt(null);
        isSendingRef.current = false;
        setIsSending(false);
        abortRef.current = null;
        // 当前回复结束后，自动续发排队中的下一条。
        drainQueue();
      }
    })();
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

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    void window.terminalTools?.cancel?.();
    isSendingRef.current = false;
    setIsSending(false);
    // 中止是「立即生效」：不等被中止的请求自己走完 finally，
    // 否则气泡会一直转圈，而且旧流的 finally 会和新一次发送抢状态。
    const stoppedId = activeIdRef.current;
    if (stoppedId) {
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
    }
    setThinking(null);
    setThinkingConversationId(null);
    setThinkingReasoning("");
    setThinkingTools([]);
    setThinkingStages([]);
    setThinkingStartedAt(null);
    // 停止当前生成后，队列里的下一条继续发送；不想继续可在队列面板移除。
    drainQueue();
  };

  const removeQueuedMessage = (id: string) => {
    queuedRef.current = queuedRef.current.filter((entry) => entry.id !== id);
    syncQueuedView();
  };

  const clearQueuedMessages = () => {
    queuedRef.current = queuedRef.current.filter(
      (entry) => entry.conversationId !== activeIdRef.current,
    );
    syncQueuedView();
  };

  return {
    send,
    editMessage,
    stop,
    isSending,
    queuedMessages,
    removeQueuedMessage,
    clearQueuedMessages,
    /** 服务端虚拟生命快照（关系阶段/心情），用于页头展示 */
    personaSnapshot,
    // 生成态绑定到发起它的会话，切换会话时自动隐藏，避免旧会话动画残留。
    thinking: thinkingConversationId === activeId ? thinking : null,
    thinkingReasoning,
    thinkingTools,
    thinkingStages,
    thinkingStartedAt,
    followSignal,
  };
}
