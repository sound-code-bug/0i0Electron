import {
  Component,
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { ArrowDown, LoaderCircle } from "lucide-react";
import {
  characters,
  type AiMessage,
  type DialogueCharacter,
  type DialogueCharacterId,
  type DialogueMessage,
} from "../data";
import DialogueIconButton from "./DialogueIconButton";
import Message from "./Message";
import Thinking from "./Thinking";
import type { ProcessStage, ToolRecord } from "../types";
import { type InteractionResult } from "@/services/interaction-tools";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import TimeSeparator from "./TimeSeparator";
import {
  formatTimeSeparator,
  shouldShowMessageTimeSeparator,
} from "../utils/format";
import {
  dialogueMessageKey,
  isPunctuationOnlyRepeat,
} from "../utils/dialogue-data";
import { useChatScroll } from "../hooks/useChatScroll";

class MessageErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[dialogue] 消息渲染失败，已跳过该条消息", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-dashed border-(--dlg-border) bg-(--dlg-surface)/60 px-4 py-3 text-center text-[13px] text-(--dlg-text-muted)">
          这条消息渲染失败，已跳过显示
        </div>
      );
    }
    return this.props.children;
  }
}

function toolRecordKey(tool: ToolRecord): string {
  // tool_call_id 是执行事实的唯一标识。不同 id 的相同参数可能是合法重复操作
  // （例如连续 desktop_observe），不能仅按参数把它们错误合并。
  return tool.id ? `id:${tool.id}` : `call:${tool.name}:${tool.args}`
}

export function filterThinkingToolsByMessages(
  tools: readonly ToolRecord[],
  messages: readonly DialogueMessage[],
): ToolRecord[] {
  const represented = new Set<string>()
  for (const message of messages) {
    if (message.role !== "ai") continue
    for (const tool of message.tools ?? []) {
      represented.add(toolRecordKey(tool))
    }
  }
  return tools.filter((tool) => !represented.has(toolRecordKey(tool)))
}

export function filterThinkingReasoningByMessages(
  reasoning: string,
  messages: readonly DialogueMessage[],
): string {
  const normalized = reasoning.trim()
  if (!normalized) return ""
  return messages.some(
    (message) =>
      message.role === "ai" &&
      message.reasoning?.trim() === normalized,
  )
    ? ""
    : reasoning
}

function mergeToolRecords(
  previous: ToolRecord[] | undefined,
  latest: ToolRecord[] | undefined,
): ToolRecord[] | undefined {
  const merged = new Map<string, ToolRecord>()
  for (const tool of [...(previous ?? []), ...(latest ?? [])]) {
    merged.set(toolRecordKey(tool), tool)
  }
  return merged.size ? Array.from(merged.values()) : undefined
}

/**
 * 工具轮次会把同一段正文拆成连续的多条 AI 消息。
 * 显示时合并正文完全相同、或只差句末标点的相邻消息，并采用最新一条的工具状态。
 */
export function mergeAdjacentToolMessages(
  messages: DialogueMessage[],
): DialogueMessage[] {
  const merged: DialogueMessage[] = []
  for (const message of messages) {
    const previous = merged[merged.length - 1]
    if (
      message.role === 'ai' &&
      previous?.role === 'ai' &&
      message.charId === previous.charId &&
      (message.speakerName ?? '') === (previous.speakerName ?? '')
    ) {
      const previousText = previous.lines.join('\n').trim()
      const currentText = message.lines.join('\n').trim()
      const previousHasTools = (previous.tools?.length ?? 0) > 0
      const currentHasTools = (message.tools?.length ?? 0) > 0
      // 同一句话在工具轮次前后各流出一遍时，后一条往往只多了句末标点；
      // 只比对「完全相同」会漏掉这种，导致同一句连着显示两个气泡。
      const punctuationRepeat = isPunctuationOnlyRepeat(previousText, currentText)
      const sameText = previousText === currentText || punctuationRepeat
      if (
        sameText &&
        (previousText || (previousHasTools && currentHasTools)) &&
        (previousHasTools || currentHasTools || punctuationRepeat)
      ) {
        const latest = message as AiMessage
        const older = previous as AiMessage
        merged[merged.length - 1] = {
          ...older,
          ...latest,
          // 保留更完整的那句（通常带句末标点，也可能更长）
          lines:
            previousText.length >= currentText.length
              ? older.lines
              : latest.lines,
          reasoning: latest.reasoning || older.reasoning,
          tools: mergeToolRecords(older.tools, latest.tools),
          memoryUsed: latest.memoryUsed ?? older.memoryUsed,
          agentId: latest.agentId ?? older.agentId,
        }
        continue
      }
    }
    merged.push(message)
  }
  return merged
}

interface MessageTimelineProps {
  messages: DialogueMessage[];
  conversationId?: string;
  agentId?: number;
  thinking: DialogueCharacterId | null;
  thinkingReasoning?: string;
  thinkingTools?: ToolRecord[];
  /** 生成过程时间线（准备 / 思考 / 组织回复 / 工具 / 检查内容） */
  thinkingStages?: ProcessStage[];
  /** 本轮开始时间，用于显示总耗时 */
  thinkingStartedAt?: number | null;
  streamMode: boolean;
  followSignal: number;
  roleplayCharacter?: DialogueCharacter;
  /** 缺少明确发言人时使用的默认角色（主要用于剧情对白）。 */
  fallbackCharacter?: DialogueCharacter;
  /** 剧情模式不显示角色头像，只显示姓名；临时人物自动标注 NPC。 */
  storyMode?: boolean;
  /**
   * 角色信息覆盖范围：
   * - conversation：当前会话的所有 AI 消息都使用该角色（角色对话默认行为）
   * - message：仅 charId 匹配的消息使用该角色（群聊按成员区分）
   */
  characterOverrideScope?: "conversation" | "message";
  historyLoading?: boolean;
  historyHasMore?: boolean;
  historyLoadingOlder?: boolean;
  onLoadOlder?: () => Promise<boolean>;
  onOpenLink?: (url: string) => void;
  onSelectChoice?: (text: string) => void;
  onResolveInteraction?: (tool: ToolRecord, result: InteractionResult) => void;
  /** 编辑一条已发送的用户消息 */
  onEditMessage?: (messageId: number, text: string) => void;
  editDisabled?: boolean;
  /**
   * 非标准消息的自定义渲染（群聊邀请卡等）。
   * 返回非空节点时替代默认气泡，返回 null 则走常规渲染。
   */
  renderOverride?: (item: DialogueMessage, index: number) => ReactNode | null;
  /** 追加在滚动内容末尾的节点（群聊的独立工具过程等）。 */
  footer?: ReactNode;
  /** 没有任何消息时展示的空态，替代默认的加载指示。 */
  emptyState?: ReactNode;
}

export function shouldShowThinkingPanel(
  thinking: DialogueCharacterId | null,
  hasStreamingContent: boolean,
  thinkingTools: readonly ToolRecord[],
  hasProcessContent = true,
): boolean {
  if (!thinking || hasStreamingContent) return false
  const uniqueTools = Array.from(
    new Map(thinkingTools.map((tool) => [tool.id || `${tool.name}:${tool.args}`, tool])).values(),
  )
  // 已完成的工具已经由消息气泡展示；实时面板只负责正在执行或等待确认的工具。
  return (
    hasProcessContent ||
    uniqueTools.some((tool) => tool.status === 'running')
  )
}

export default function MessageTimeline({
  messages,
  conversationId = "",
  agentId,
  thinking,
  thinkingReasoning = "",
  thinkingTools = [],
  thinkingStages = [],
  thinkingStartedAt = null,
  streamMode,
  followSignal,
  roleplayCharacter,
  fallbackCharacter,
  storyMode = false,
  characterOverrideScope = "conversation",
  historyLoading = false,
  historyHasMore = false,
  historyLoadingOlder = false,
  onLoadOlder,
  onOpenLink,
  onSelectChoice,
  onResolveInteraction,
  onEditMessage,
  editDisabled = false,
  renderOverride,
  footer,
  emptyState,
}: MessageTimelineProps) {
  const dialogueCharacters = useDialogueCharactersContext();
  const knownStorySpeakers = useMemo(
    () =>
      new Set(
        [
          "众人",
          fallbackCharacter?.name,
          ...Object.values(dialogueCharacters.byId).map(
            (character) => character.name,
          ),
        ].filter((name): name is string => Boolean(name)),
      ),
    [dialogueCharacters.byId, fallbackCharacter?.name],
  );
  const contentRef = useRef<HTMLDivElement>(null);
  const loadingOlderRef = useRef(false);
  const pendingPrependRef = useRef<{
    firstMessageId: DialogueMessage["id"] | undefined;
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const {
    viewportRef: scrollRef,
    showScrollToBottom,
    scrollToBottom,
    followIfNeeded,
    resetToBottom,
    stopFollowing,
  } = useChatScroll<HTMLDivElement>();
  const visibleMessages = useMemo(
    () => mergeAdjacentToolMessages(messages),
    [messages],
  );
  /**
   * 工具轮在实时流里是「每条轮次一个空正文消息 + 工具记录」，
   * 而历史接口会把它们合并到最终那条回复上。两边渲染不一致，
   * 用户就会觉得「一边多个头像、刷新后顺序变了」。
   * 这里在渲染层统一成历史接口的形态：工具记录挂到紧随其后的正文消息上。
   */
  const displayMessages = useMemo(() => {
    const result: DialogueMessage[] = [];
    let assistantRun: AiMessage[] = [];
    // 实时流、历史同步和中断恢复可能把同一 tool_call_id 放进多条本地消息。
    // 在整个时间线只允许它出现一次；不同 tool_call_id 即使参数相同也保留，
    // 因为连续 observe / wait 等调用本身就是合法的重复动作。
    const representedToolKeys = new Set<string>();
    const claimTools = (tools: ToolRecord[] | undefined): ToolRecord[] => {
      const claimed: ToolRecord[] = [];
      for (const tool of tools ?? []) {
        const key = toolRecordKey(tool);
        if (representedToolKeys.has(key)) continue;
        representedToolKeys.add(key);
        claimed.push(tool);
      }
      return claimed;
    };

    const flushAssistantRun = () => {
      if (assistantRun.length === 0) return;
      const hasTools = assistantRun.some(
        (message) => (message.tools?.length ?? 0) > 0,
      );
      // 没有工具的连续 AI 消息可能是正常的分段回复，保持原样。
      if (!hasTools) {
        result.push(...assistantRun);
        assistantRun = [];
        return;
      }

      const tools = claimTools(
        assistantRun.flatMap((message) => message.tools ?? []),
      );
      // 工具轮里的旁白（「稍等，我换个入口试试」）按发生顺序逐条保留，
      // 每一轮都渲染成一条独立气泡向下追加。
      // 之前这里只保留「最终正文」，工具轮里说的话因为带 tools 被整段丢弃，
      // 于是连续工具轮中每次开口都会顶掉上一条，用户看到的是气泡内容被就地替换。
      const finalLines: string[] = [];
      for (const message of assistantRun) {
        const lines = message.lines.map((line) => line.trim()).filter(Boolean);
        for (const line of lines) {
          // 只去掉相邻的完全重复：模型连续两轮复述同一句时不重复占位。
          // 不做跨轮全局去重，否则旁白的先后顺序会被打乱。
          if (finalLines[finalLines.length - 1] === line) continue;
          finalLines.push(line);
        }
      }
      const latestWithText = [...assistantRun]
        .reverse()
        .find((message) => message.lines.join("").trim() !== "");
      const owner =
        latestWithText ?? assistantRun[assistantRun.length - 1];
      const latestReasoning = [...assistantRun]
        .reverse()
        .find((message) => message.reasoning?.trim());
      const latestImage = [...assistantRun]
        .reverse()
        .find((message) => message.imageUrl);
      const memoryUsed = [...assistantRun]
        .reverse()
        .find((message) => (message.memoryUsed ?? 0) > 0)?.memoryUsed;

      result.push({
        ...owner,
        lines: finalLines,
        tools: tools.length > 0 ? tools : undefined,
        reasoning: latestReasoning?.reasoning ?? owner.reasoning,
        imageUrl: latestImage?.imageUrl ?? owner.imageUrl,
        memoryUsed: memoryUsed ?? owner.memoryUsed,
        streaming: assistantRun.some((message) => message.streaming === true),
      });
      assistantRun = [];
    };

    for (const message of visibleMessages) {
      if (message.role === "ai") {
        assistantRun.push(message);
      } else {
        flushAssistantRun();
        result.push(message);
      }
    }
    flushAssistantRun();
    return result;
  }, [visibleMessages]);
  /**
   * 是否已有正在流式输出的正文。
   * 正文一旦开始就由消息气泡承载，实时面板只负责「等待首字 / 思考中」，
   * 否则同一段内容会在气泡和面板里各渲染一遍。
   */
  const hasStreamingContent = visibleMessages.some((item) => {
    if (item.role === "user") return false;
    if (!item.streaming) return false;
    // 旁白先出现也算已有内容，此时不需要再挂一个等待指示
    if (item.role === "narration") return item.text.trim().length > 0;
    return item.lines.join("").trim().length > 0;
  });
  const unrepresentedThinkingTools = useMemo(
    () => filterThinkingToolsByMessages(thinkingTools, visibleMessages),
    [visibleMessages, thinkingTools],
  );
  const unrepresentedThinkingReasoning = useMemo(
    () => filterThinkingReasoningByMessages(thinkingReasoning, visibleMessages),
    [thinkingReasoning, visibleMessages],
  );
  const hasLiveProcessContent =
    unrepresentedThinkingReasoning.trim() !== "" ||
    thinkingStages.some(
      (stage) =>
        stage.key === "decision" ||
        stage.status === "active" ||
        stage.status === "error",
    );
  // 已被消息气泡接管的工具不再进入底部面板，避免同一 tool_call_id 被渲染两份。
  const hasResolvedStages = thinkingStages.some(
    (stage) =>
      stage.key.split(":")[0] === "think" ||
      stage.status === "done" ||
      stage.status === "error",
  );
  // 首包前的占位计划延迟出现：后端通常 100~300ms 就下发真实 stages，
  // 立刻显示占位会让「正在理解你的消息…」闪一下就被替换掉。
  const [thinkingReady, setThinkingReady] = useState(false);
  const thinkingCharacterRef = useRef<DialogueCharacterId | null>(null);
  useEffect(() => {
    if (!thinking) {
      thinkingCharacterRef.current = null;
      setThinkingReady(false);
      return;
    }
    const isNewCharacter = thinkingCharacterRef.current !== thinking;
    thinkingCharacterRef.current = thinking;
    if (hasResolvedStages) {
      setThinkingReady(true);
      return;
    }
    if (!isNewCharacter) return;
    setThinkingReady(false);
    const timer = window.setTimeout(() => setThinkingReady(true), 500);
    return () => window.clearTimeout(timer);
  }, [thinking, hasResolvedStages]);
  const showThinking =
    thinkingReady &&
    shouldShowThinkingPanel(
      thinking,
      hasStreamingContent,
      unrepresentedThinkingTools,
      hasLiveProcessContent,
    );
  const thinkingNode =
    showThinking && thinking ? (
      <Thinking
        character={
          roleplayCharacter ??
          dialogueCharacters.byId[thinking] ??
          fallbackCharacter ??
          characters[thinking] ?? {
            id: thinking,
            name: "角色",
            avatar: "角",
            color: "#64748B",
            tagline: "",
            status: "",
            emotion: "",
          }
        }
        reasoning={unrepresentedThinkingReasoning}
        tools={unrepresentedThinkingTools}
        stages={thinkingStages}
        startedAt={thinkingStartedAt}
        hideAvatar={storyMode}
      />
    ) : null;

  useEffect(() => {
    resetToBottom();
    // 发送是强制跟随：新消息、思考面板、输入区高度变化都可能延后改变滚动高度，
    // 只在 180ms 补一次会停在半路，所以在一段时间内多次补滚。
    let frame = 0;
    const scroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        followIfNeeded("auto");
        frame = requestAnimationFrame(() => followIfNeeded("auto"));
      });
    };
    scroll();
    const timers = [80, 200, 420, 800].map((delay) =>
      window.setTimeout(() => followIfNeeded("auto"), delay),
    );
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [followIfNeeded, followSignal, resetToBottom]);

  useEffect(() => {
    pendingPrependRef.current = null;
    loadingOlderRef.current = false;
    resetToBottom();
  }, [conversationId, resetToBottom]);

  useEffect(() => {
    // 流式内容/思考面板变化时直接置底；smooth 会被连续更新不断打断。
    followIfNeeded("auto");
  }, [
    messages,
    thinking,
    unrepresentedThinkingTools,
    thinkingStages,
    thinkingReasoning,
    followIfNeeded,
  ]);

  // 输入区/队列面板高度变化会改变滚动容器可视高度；贴底时同步补一次。
  // 同时监听内容本身：流式文字、图片加载都会长高，不跟着补就会停在半路。
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const keepBottom = () => {
      followIfNeeded("auto");
    };
    const observer = new ResizeObserver(keepBottom);
    observer.observe(container);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [followIfNeeded, scrollRef]);

  useLayoutEffect(() => {
    const pending = pendingPrependRef.current;
    if (!pending) return;
    if (messages[0]?.id === pending.firstMessageId) return;

    const container = scrollRef.current;
    if (container) {
      container.scrollTop =
        pending.scrollTop + (container.scrollHeight - pending.scrollHeight);
    }
    pendingPrependRef.current = null;
  }, [messages]);

  useEffect(() => {
    if (historyLoadingOlder) return;
    const pending = pendingPrependRef.current;
    if (pending && messages[0]?.id === pending.firstMessageId) {
      pendingPrependRef.current = null;
    }
  }, [historyLoadingOlder, messages]);

  const loadOlderMessages = async () => {
    const container = scrollRef.current;
    if (
      !container ||
      !historyHasMore ||
      historyLoadingOlder ||
      loadingOlderRef.current ||
      !onLoadOlder
    ) {
      return;
    }

    loadingOlderRef.current = true;
    stopFollowing();
    pendingPrependRef.current = {
      firstMessageId: messages[0]?.id,
      scrollHeight: container.scrollHeight,
      scrollTop: container.scrollTop,
    };

    try {
      const prepended = await onLoadOlder();
      if (!prepended) pendingPrependRef.current = null;
    } finally {
      loadingOlderRef.current = false;
    }
  };

  // 历史清洗后，一页原始数据可能只剩一两条可见消息，页面没有滚动条，
  // 用户就无法触发“滚动到顶部加载更早记录”。此时自动向前补页。
  useEffect(() => {
    if (
      historyLoading ||
      historyLoadingOlder ||
      !historyHasMore ||
      !onLoadOlder
    ) {
      return;
    }
    const container = scrollRef.current;
    if (!container || container.scrollHeight > container.clientHeight + 24) {
      return;
    }
    const timer = window.setTimeout(() => {
      void loadOlderMessages();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    historyHasMore,
    historyLoading,
    historyLoadingOlder,
    messages.length,
    onLoadOlder,
    visibleMessages.length,
  ]);

  return (
    <>
      <div
        ref={scrollRef}
        onScroll={() => {
          const container = scrollRef.current;
          if (!container) return;
          if (container.scrollTop <= 200) void loadOlderMessages();
        }}
        className="dialogue-timeline scrollbar-hide h-full overflow-y-auto"
      >
        <div
          ref={contentRef}
          className="mx-auto max-w-[780px] space-y-5 px-5 pb-6 pt-2"
          role="log"
          aria-label="对话消息"
        >
          {displayMessages.map((item, index) => {
            // 必须取自 displayMessages：合并工具轮后它比 visibleMessages 短，
            // 用同一个 index 去索引 visibleMessages 会错位到别的消息上。
            const previous = displayMessages[index - 1]
            const showTime = shouldShowMessageTimeSeparator(
              previous?.timestamp,
              item.timestamp,
            )
            const override = renderOverride?.(item, index) ?? null
            // speakerName 只存在于 AI 消息上，先收窄再判断，避免联合类型取值报错
            const itemSpeaker =
              item.role === "ai" ? item.speakerName : undefined
            const missingSpeaker =
              !itemSpeaker?.trim() ||
              itemSpeaker === "角色" ||
              itemSpeaker === "成员"
            const characterOverride =
              roleplayCharacter &&
              item.role === "ai" &&
              (
                characterOverrideScope === "conversation" ||
                String(item.charId) === String(roleplayCharacter.id)
              )
                ? roleplayCharacter
                : item.role === "ai" && missingSpeaker
                  ? fallbackCharacter
                  : undefined
            return (
              <Fragment key={dialogueMessageKey(item)}>
                <div data-message-row>
                  {showTime && item.timestamp ? (
                    <TimeSeparator time={formatTimeSeparator(item.timestamp)} />
                  ) : null}
                  <MessageErrorBoundary>
                    {override ?? (
                      <Message
                        item={item}
                        agentId={item.role === "ai" ? item.agentId ?? agentId : undefined}
                        isLatest={index === displayMessages.length - 1}
                        hasLaterMessage={index < displayMessages.length - 1}
                        streamMode={streamMode}
                        characterOverride={characterOverride}
                        storyMode={storyMode}
                        knownSpeakerNames={knownStorySpeakers}
                        onOpenLink={onOpenLink}
                        onSelectChoice={onSelectChoice}
                        onResolveInteraction={onResolveInteraction}
                        onEditMessage={onEditMessage}
                        editDisabled={editDisabled}
                      />
                    )}
                  </MessageErrorBoundary>
                </div>
              </Fragment>
            )
          })}
          {emptyState ?? (historyLoading && messages.length === 0 && (
            <div className="flex justify-center">
              <LoaderCircle
                className="size-5 animate-spin text-(--dlg-text-muted)"
                aria-label="正在加载对话"
              />
            </div>
          ))}
          {footer}
          {thinkingNode}
        </div>
      </div>

      {showScrollToBottom && (
        <DialogueIconButton
          icon={ArrowDown}
          label="回到最新消息"
          onClick={() => {
            scrollToBottom("smooth");
          }}
          size="lg"
          className="dialogue-scroll-bottom-btn absolute right-8 z-40 border border-(--dlg-border) bg-(--dlg-surface) backdrop-blur-md"
        />
      )}
    </>
  );
}

