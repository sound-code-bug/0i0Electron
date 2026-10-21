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
import { executeAgentTool } from "@/services/agent-tools";
import {
  BROWSER_TOOLS,
  isBrowserAvailable,
  isBrowserToolRequest,
} from "@/services/browser-tools";
import { getDesktopToolDefs } from "@/services/desktop-tools";
import { IMAGE_TOOLS, IMAGE_TOOL_NAMES } from "@/services/image-tools";
import { INTERACTION_TOOLS } from "@/services/interaction-tools";
import { syncClientReplyToWechat } from "@/services/wechat-sync";
import {
  resolveAttachmentImages,
  type ComposerAttachment,
} from "@/components/composer/attachments";
import type {
  DialogueCharacterId,
  DialogueConversation,
  DialogueMessage,
} from "../data";
import { buildOutgoingMessage } from "../utils/composer";
import {
  applyStoryState,
  buildStoryMessages,
  dialogueMessageText,
  getGeneratedImageUrls,
} from "../utils/dialogue-data";
import { toRunningRecord } from "../utils/sse-reducer";
import type { ToolRecord } from "../types";
import {
  MAX_IDENTICAL_TOOL_CALLS,
  MAX_TOOL_ROUNDS,
  repeatedToolCallResult,
  toolCallSignature,
} from "../utils/tool-loop";

interface UseDialogueChatOptions {
  activeId: string;
  active?: DialogueConversation;
  setActiveId: Dispatch<SetStateAction<string>>;
  setConversations: Dispatch<SetStateAction<DialogueConversation[]>>;
  mergeServerConversations: (items: Conversation[]) => void;
  ensurePendingConversation: () => Promise<string | null>;
  isWechatConversation: boolean;
  speaking: DialogueCharacterId;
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
  streamMode,
  thinkingMode,
}: UseDialogueChatOptions) {
  const [thinking, setThinking] = useState<DialogueCharacterId | null>(null);
  const [thinkingConversationId, setThinkingConversationId] = useState<
    string | null
  >(null);
  const [thinkingReasoning, setThinkingReasoning] = useState("");
  const [thinkingTools, setThinkingTools] = useState<ToolRecord[]>([]);
  const [imageGeneratingConversationId, setImageGeneratingConversationId] =
    useState<string | null>(null);
  const [followSignal, setFollowSignal] = useState(0);
  const optimisticMessageIdRef = useRef(-1);
  // 防重入：AI 回复生成期间拦截重复发送，避免并发 SSE 连接
  const isSendingRef = useRef(false);
  const activeIdRef = useRef(activeId);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const send = async (
    textArg?: string,
    attachments: ComposerAttachment[] = [],
    skillIds: number[] = [],
    contextBindings: HomeContextBinding[] = [],
  ) => {
    // 非图片附件无法进入多模态输入，退化为文本说明；图片走 images 字段。
    const attachmentNames = attachments
      .filter((item) => !item.isImage)
      .map((item) => item.name)
      .join("、");
    const text = buildOutgoingMessage(textArg ?? "", attachmentNames);
    const displayText = (textArg ?? "").trim();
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

    let images: string[] = [];
    if (attachments.some((item) => item.isImage)) {
      images = await resolveAttachmentImages(attachments);
    }
    const nonImageAttachments = attachments.filter(
      (attachment) => !attachment.isImage,
    );
    const fileIds = nonImageAttachments
      .map((attachment) => attachment.serverId)
      .filter((id): id is number => Number.isInteger(id) && Number(id) > 0);
    if (fileIds.length !== nonImageAttachments.length) {
      isSendingRef.current = false;
      message.warning("附件仍在上传或上传失败，请稍候或重新选择");
      return;
    }

    let conversationId = activeId;
    const startActiveId = activeId;
    const storyMode = active?.type === "story";
    if (!conversationId) {
      try {
        conversationId = (await ensurePendingConversation()) || "";
      } catch (error) {
        isSendingRef.current = false;
        message.error(error instanceof Error ? error.message : "创建会话失败");
        return;
      }
    }
    if (!conversationId) {
      isSendingRef.current = false;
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
                  text: displayText,
                  attachments: attachments.length
                    ? attachments.map((item) => ({
                        name: item.name,
                        url: item.previewUrl,
                        isImage: item.isImage,
                            fileId: item.serverId,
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
      );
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
          : [
              ...(IMAGE_TOOLS as unknown as unknown[]),
              ...(isBrowserAvailable() || isBrowserToolRequest(text)
                ? (BROWSER_TOOLS as unknown as unknown[])
                : []),
              ...(getDesktopToolDefs() as unknown as unknown[]),
              ...(INTERACTION_TOOLS as unknown as unknown[]),
            ];
        let toolResults: ToolResultPayload[] = [];
        let toolRoundReasoning = "";
        let forceFinal = false;
        const toolAttempts = new Map<string, number>();
        let lastToolSignature = "";
        let generatedImageId = Date.now() + 1000;
        const generatedImageUrls: string[] = [];
        // 工具轮次里已经说出口的文字（会并入正文气泡）
        let accumulatedNotes = "";
        // 思考模式下收集的推理文本，仅用于展示思考过程
        let accumulatedReasoning = "";
        const accumulatedTools: ToolRecord[] = [];

        const appendGeneratedImages = (
          imageUrls: string[],
          removeMessageIds: number[] = [],
        ) => {
          setConversations((current) =>
            current.map((conversation) => {
              if (conversation.id !== conversationId) return conversation;

              const existingImageUrls = new Set(
                conversation.messages.flatMap((item) =>
                  item.role === "ai" && item.imageUrl ? [item.imageUrl] : [],
                ),
              );
              const newImageUrls = imageUrls.filter(
                (url) => !existingImageUrls.has(url),
              );
              if (newImageUrls.length === 0) return conversation;

              const explicitRemoveIds = new Set(removeMessageIds);
              const messages = conversation.messages.filter(
                (item) =>
                  !(
                    explicitRemoveIds.has(item.id) ||
                    (item.id === streamingMessageId &&
                      item.role === "ai" &&
                      !item.lines.join("").trim() &&
                      !item.reasoning)
                  ),
              );
              const imageMessages: DialogueMessage[] = newImageUrls.map(
                (imageUrl) => ({
                  id: generatedImageId++,
                  role: "ai",
                  charId: speaking,
                  lines: [],
                  imageUrl,
                }),
              );

              return {
                ...conversation,
                messages: [...messages, ...imageMessages],
                last: "[图片]",
                time: "刚刚",
              };
            }),
          );
          setFollowSignal((value) => value + 1);
          setThinking(null);
          setThinkingConversationId(null);
        };

        let finalReplyText = "";
        for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round += 1) {
          // 每次请求使用独立气泡，保留工具轮次里的文字、思考和工具状态，
          // 不能复用并清空上一条消息，否则中间内容会全部消失。
          streamingMessageId = conversationMessageBaseId + round * 1000;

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
          let awaitingTools = false;
          let memoryUsed = 0;

          const commitAssistantText = (streaming: boolean) => {
            if (storyMode) return;
            if (generatedImageUrls.length > 0) return;
            const text = visibleAssistantText || assistantText;
            // 不再因为「只有推理文本」就创建气泡（推理过程不展示）
            if (!text && !accumulatedNotes) {
              return;
            }
            // 思考过程：只有用户打开思考模式才有内容，
            // 流式期间交给实时面板展示，收尾时才挂到气泡上，
            // 避免同一段推理在面板和气泡里各出现一次。
            const messageReasoning =
              !streaming && thinkingMode && accumulatedReasoning
                ? accumulatedReasoning
                : undefined;
            setConversations((current) =>
              current.map((conversation) => {
                if (conversation.id !== conversationId) return conversation;
                const messages = [...conversation.messages];
                const aiMessage = {
                  id: streamingMessageId,
                  role: "ai" as const,
                  charId: speaking,
                  // 工具轮次里已经产出的正文并入气泡，不再塞进「思考过程」折叠块
                  lines: [accumulatedNotes, text].filter(Boolean),
                  reasoning: messageReasoning,
                  tools: accumulatedTools.length
                    ? accumulatedTools.map((tool) => ({ ...tool }))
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

          const { stream, response } = await streamChat({
            conversationUuid: conversationId,
            message: text,
            stream: streamMode,
            splitReply: true,
            images: round === 0 && images.length ? images : undefined,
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
          });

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
                  // 后端确认直接生成图片时才显示生成态，避免关键词误判导致澄清问题时仍显示"生成中"
                  if (payload.direct_image) {
                    setImageGeneratingConversationId(conversationId);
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
                  pendingToolCalls.push(toolCall);
                  accumulatedTools.push(
                    toRunningRecord({
                      ...toolCall,
                      content: "",
                    }),
                  );
                  setThinkingTools([...accumulatedTools]);
                }
                if (event === "awaiting_tools") {
                  awaitingTools = true;
                }
                if (event === "error") {
                  streamError = String(payload.message ?? "流式对话失败");
                }
              },
              () => {},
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
              pendingToolCalls.push(toolCall);
              accumulatedTools.push(
                toRunningRecord({
                  ...toolCall,
                  content: "",
                }),
              );
              setThinkingTools([...accumulatedTools]);
            }
          }

          await flushAssistantText();
          if (streamError) {
            throw new Error(streamError);
          }

          if (!awaitingTools || pendingToolCalls.length === 0) {
            finalReplyText = [accumulatedNotes, assistantText.trim()]
              .filter(Boolean)
              .join("\n\n");
            commitAssistantText(false);
            setThinking(null);
            setThinkingConversationId(null);
            break;
          }
          if (forceFinal) {
            finalReplyText = [accumulatedNotes, assistantText.trim()]
              .filter(Boolean)
              .join("\n\n");
            break;
          }

          if (assistantText.trim()) {
            accumulatedNotes = [accumulatedNotes, assistantText.trim()]
              .filter(Boolean)
              .join("\n\n");
          }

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
              const index = accumulatedTools.findIndex(
                (tool) => tool.id === result.tool_call_id,
              );
              if (index >= 0) {
                accumulatedTools[index] = {
                  ...accumulatedTools[index],
                  status: "error",
                  result: result.content,
                };
              }
            }
            setThinkingTools([...accumulatedTools]);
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
              const index = accumulatedTools.findIndex(
                (tool) => tool.id === repeated.tool_call_id,
              );
              if (index >= 0) {
                accumulatedTools[index] = {
                  ...accumulatedTools[index],
                  status: "error",
                  result: repeated.content,
                };
              }
              setThinkingTools([...accumulatedTools]);
              continue;
            }

            const isImageCall = IMAGE_TOOL_NAMES.has(call.name);
            if (isImageCall) {
              setImageGeneratingConversationId(conversationId);
            }
            const result = await executeAgentTool(call, {
              conversationId,
              supportsInteraction: true,
            });
            if (isImageCall) setImageGeneratingConversationId(null);
            results.push(result);
            const index = accumulatedTools.findIndex(
              (tool) => tool.id === result.tool_call_id,
            );
            if (index >= 0) {
              accumulatedTools[index] = {
                ...accumulatedTools[index],
                status: "done",
                result: result.content,
              };
            }
            setThinkingTools([...accumulatedTools]);

            const resultImageUrls = getGeneratedImageUrls(result);
            if (resultImageUrls.length > 0) {
              generatedImageUrls.push(...resultImageUrls);
            }
          }
          toolRoundReasoning = assistantReasoning;
          toolResults = [...toolResults, ...results];
        }

        if (generatedImageUrls.length > 0) {
          appendGeneratedImages(generatedImageUrls, [streamingMessageId]);
        }

        if (!storyMode && finalReplyText.trim()) {
          void syncClientReplyToWechat(conversationId, finalReplyText.trim());
        }

        setThinking(null);
        setThinkingConversationId(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        setImageGeneratingConversationId(null);
        const response = await getConversations(1, 200);
        mergeServerConversations(response.data?.data ?? []);
        // 仅当用户仍停留在本次发送的会话时才切回，避免把已切换会话的用户拉回旧会话
        if (activeIdRef.current === startActiveId) {
          setActiveId(conversationId);
        }
      } catch (error) {
        setThinking(null);
        setThinkingConversationId(null);
        setThinkingReasoning("");
        setThinkingTools([]);
        setImageGeneratingConversationId(null);
        message.error(error instanceof Error ? error.message : "消息发送失败");
      } finally {
        isSendingRef.current = false;
      }
    })();
  };

  return {
    send,
    // 生成态绑定到发起它的会话，切换会话时自动隐藏，避免旧会话动画残留。
    thinking: thinkingConversationId === activeId ? thinking : null,
    thinkingReasoning,
    thinkingTools,
    imageGeneratingConversationId,
    followSignal,
  };
}
