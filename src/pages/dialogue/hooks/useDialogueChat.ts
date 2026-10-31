import {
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
import { getDialogueToolDefs } from "@/services/dialogue-toolset";
import { syncClientReplyToWechat } from "@/services/wechat-sync";
import {
  collectAttachmentFileIds,
  resolveAttachmentImages,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import type {
  DialogueCharacterId,
  DialogueConversation,
} from "../data";
import { buildOutgoingMessage } from "../utils/composer";
import {
  applyStoryState,
  buildStoryMessages,
  dialogueMessageText,
  endDialogueStreaming,
  toDialogueReplyLines,
} from "../utils/dialogue-data";
import { toRunningRecord } from "../utils/sse-reducer";
import type { ToolRecord } from "../types";
import {
  MAX_IDENTICAL_TOOL_CALLS,
  MAX_TOOL_ROUNDS,
  repeatedToolCallResult,
  toolCallSignature,
} from "../utils/tool-loop";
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
}: UseDialogueChatOptions) {
  const [thinking, setThinking] = useState<DialogueCharacterId | null>(null);
  const [thinkingConversationId, setThinkingConversationId] = useState<
    string | null
  >(null);
  const [thinkingReasoning, setThinkingReasoning] = useState("");
  const [thinkingTools, setThinkingTools] = useState<ToolRecord[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [followSignal, setFollowSignal] = useState(0);
  const optimisticMessageIdRef = useRef(-1);
  // 防重入：AI 回复生成期间拦截重复发送，避免并发 SSE 连接
  const isSendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef(activeId);
  const activeAgentId = active?.agentId;
  const soulKey = agentSoulKey(activeAgentId, agentName);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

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
  ) => {
    // 非图片附件已在输入框内上传完成，这里只传文件 ID；图片走 images 字段。
    const attachmentNames = attachments
      .filter((item) => !item.isImage)
      .map((item) => item.name)
      .join("、");
    const fileIds = collectAttachmentFileIds(attachments);
    const text = buildOutgoingMessage(textArg ?? "", attachmentNames);
    if (!text && attachments.length === 0) return;

    if (!getClientToken()) {
      message.warning("请先登录后再发送消息");
      return;
    }

    if (isSendingRef.current) {
      message.warning("正在生成回复，请稍候");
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
      current.map((conversation) =>
        conversation.id === conversationId
          ? {
              ...conversation,
              messages: [
                ...conversation.messages,
                {
                  id: optimisticMessageIdRef.current--,
                  role: "user",
                  text,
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
                text ||
                (attachments.some((item) => item.isImage)
                  ? "[图片]"
                  : "[附件]"),
              time: "刚刚",
            }
          : conversation,
      ),
    );
    setFollowSignal((value) => value + 1);
    setThinking(speaking);
    setThinkingConversationId(conversationId);
    setThinkingReasoning("");
    setThinkingTools([]);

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
          : getDialogueToolDefs(activeAgentId);
        let toolResults: ToolResultPayload[] = [];
        let toolRoundReasoning = "";
        let forceFinal = false;
        const toolAttempts = new Map<string, number>();
        let lastToolSignature = "";
        // 摄像头等客户端工具产生的图片，在下一次模型请求中作为多模态输入发送。
        const pendingCameraImages: string[] = [];

        let finalReplyText = "";
        for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round += 1) {
          // 每次请求使用独立气泡，保留工具轮次里的文字、思考和工具状态，
          // 不能复用并清空上一条消息，否则中间内容会全部消失。
          streamingMessageId = conversationMessageBaseId + round * 1000;
          const roundTimestamp = Date.now();

          let assistantText = "";
          let assistantReasoning = "";
          let visibleAssistantText = "";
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
          const roundTools: ToolRecord[] = [];
          // 实时活动区只承载当前轮。上一轮已经由消息气泡保存，不能让它的
          // 思考和工具在下一轮的等待阶段再次出现。
          let accumulatedReasoning = "";
          const roundThinkingTools: ToolRecord[] = [];
          setThinkingReasoning("");
          setThinkingTools([]);
          let awaitingTools = false;
          let memoryUsed = 0;

          const commitAssistantText = (streaming: boolean) => {
            if (storyMode) return;
            const text = visibleAssistantText || assistantText;
            // 不再因为「只有推理文本」就创建气泡（推理过程不展示）
            if (!text && roundTools.length === 0) {
              return;
            }
            // 思考过程：只有用户打开思考模式才有内容，
            // 流式期间交给实时面板展示，收尾时才挂到气泡上，
            // 避免同一段推理在面板和气泡里各出现一次。
            const messageReasoning =
              !streaming && thinkingMode && assistantReasoning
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

          const clientMemoryContext = await loadLocalMemoryContext();
          const { stream, response } = await streamChat(
            {
              conversationUuid: conversationId,
              message: text,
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
            },
            abortController.signal,
          );

          if (streamMode) {
            await parseSSEStream(
              stream,
              (event, payload) => {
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
                  const used = Number(payload.memory_used ?? 0);
                  if (used > 0) {
                    memoryUsed = used;
                    applyMemoryUsage(used);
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
                  assistantText += payload.content;
                  queueAssistantText(payload.content);
                }
                if (
                  event === "reasoning" &&
                  typeof payload.content === "string"
                ) {
                  // 始终保留原始推理文本用于工具续传（DeepSeek 等要求回传）；
                  // 只有打开思考模式时才把它累计用于展示。
                  assistantReasoning += payload.content;
                  if (thinkingMode) {
                    accumulatedReasoning += payload.content;
                    setThinkingReasoning(accumulatedReasoning);
                  }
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
                    const record = toRunningRecord({
                      ...toolCall,
                      content: "",
                    });
                    roundTools.push(record);
                    roundThinkingTools.push({ ...record });
                    setThinkingTools([...roundThinkingTools]);
                  }
                }
                if (event === "awaiting_tools") {
                  awaitingTools = true;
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
            assistantText = String(data.content ?? "");
            assistantReasoning = String(data.reasoning_content ?? "");
            if (thinkingMode && assistantReasoning) {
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
            awaitingTools = Boolean(data.awaiting_tools);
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

          await flushAssistantText();
          if (streamError) {
            throw new Error(streamError);
          }

          if (!awaitingTools || pendingToolCalls.length === 0) {
            finalReplyText = assistantText.trim();
            commitAssistantText(false);
            setThinking(null);
            setThinkingConversationId(null);
            break;
          }
          if (forceFinal) {
            finalReplyText = assistantText.trim();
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
              commitAssistantText(false);
              continue;
            }

            const result = await executeAgentTool(call, {
              conversationId,
              agentId: activeAgentId,
              agentName: (active as { agentName?: string } | undefined)?.agentName,
              signal: abortController.signal,
              supportsInteraction: true,
            });
            results.push(result);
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
            commitAssistantText(false);
          }
          toolRoundReasoning = assistantReasoning;
          // 每轮只回传当前 pending tool_calls 的结果；历史轮次由后端按消息 ID 读取。
          toolResults = results;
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
      } finally {
        // 不依赖成功/失败分支各自清理，保证任何退出路径都不会遗留生成态。
        stopConversationStreaming();
        setThinking(null);
        setThinkingConversationId(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        isSendingRef.current = false;
        setIsSending(false);
        if (abortRef.current === abortController) {
          abortRef.current = null;
        }
      }
    })();
  };

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    void window.terminalTools?.cancel?.();
    isSendingRef.current = false;
    setIsSending(false);
  };

  return {
    send,
    stop,
    isSending,
    // 生成态绑定到发起它的会话，切换会话时自动隐藏，避免旧会话动画残留。
    thinking: thinkingConversationId === activeId ? thinking : null,
    thinkingReasoning,
    thinkingTools,
    followSignal,
  };
}
