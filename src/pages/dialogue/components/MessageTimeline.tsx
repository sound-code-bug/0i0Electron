import {
  Component,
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
import { shouldReduceMotion } from "@/utils/motion";
import DialogueIconButton from "./DialogueIconButton";
import Message from "./Message";
import Thinking from "./Thinking";
import type { ToolRecord } from "../types";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import TimeSeparator from "./TimeSeparator";
import {
  formatTimeSeparator,
  shouldShowMessageTimeSeparator,
} from "../utils/format";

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
  return tool.name + ':' + tool.args
}

function toolSignatureKey(tool: ToolRecord): string {
  return `${tool.name}\u0000${tool.args}`
}

export function filterThinkingToolsByMessages(
  tools: readonly ToolRecord[],
  messages: readonly DialogueMessage[],
): ToolRecord[] {
  const represented = new Set<string>()
  for (const message of messages) {
    if (message.role !== "ai") continue
    for (const tool of message.tools ?? []) {
      if (tool.id) represented.add(`id:${tool.id}`)
      represented.add(`call:${toolSignatureKey(tool)}`)
    }
  }
  return tools.filter(
    (tool) =>
      (!tool.id || !represented.has(`id:${tool.id}`)) &&
      !represented.has(`call:${toolSignatureKey(tool)}`),
  )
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
 * 显示时合并正文完全相同的相邻工具消息，并采用最新一条的工具状态。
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
      if (
        previousText &&
        previousText === currentText &&
        ((previous.tools?.length ?? 0) > 0 || (message.tools?.length ?? 0) > 0)
      ) {
        const latest = message as AiMessage
        const older = previous as AiMessage
        merged[merged.length - 1] = {
          ...older,
          ...latest,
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
  streamMode: boolean;
  followSignal: number;
  roleplayCharacter?: DialogueCharacter;
  historyLoading?: boolean;
  historyHasMore?: boolean;
  historyLoadingOlder?: boolean;
  onLoadOlder?: () => Promise<boolean>;
  onOpenLink?: (url: string) => void;
  onSelectChoice?: (text: string) => void;
}

export function shouldShowThinkingPanel(
  thinking: DialogueCharacterId | null,
  hasStreamingContent: boolean,
  thinkingTools: readonly ToolRecord[],
): boolean {
  if (!thinking || hasStreamingContent) return false
  const uniqueTools = Array.from(
    new Map(thinkingTools.map((tool) => [tool.id || `${tool.name}:${tool.args}`, tool])).values(),
  )
  if (uniqueTools.length === 0) return true
  // 已完成的工具已经由消息气泡展示；实时面板只负责正在执行或等待确认的工具。
  return uniqueTools.some((tool) => tool.status === 'running')
}

export default function MessageTimeline({
  messages,
  conversationId = "",
  agentId,
  thinking,
  thinkingReasoning = "",
  thinkingTools = [],
  streamMode,
  followSignal,
  roleplayCharacter,
  historyLoading = false,
  historyHasMore = false,
  historyLoadingOlder = false,
  onLoadOlder,
  onOpenLink,
  onSelectChoice,
}: MessageTimelineProps) {
  const dialogueCharacters = useDialogueCharactersContext();
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadingOlderRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  const pendingPrependRef = useRef<{
    firstMessageId: DialogueMessage["id"] | undefined;
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const visibleMessages = useMemo(
    () => mergeAdjacentToolMessages(messages),
    [messages],
  );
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
  // 已被消息气泡接管的工具不再进入底部面板，避免同一 tool_call_id 被渲染两份。
  const showThinking = shouldShowThinkingPanel(
    thinking,
    hasStreamingContent,
    unrepresentedThinkingTools,
  );

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior });
  };

  useEffect(() => {
    setIsNearBottom(true);
    scrollToBottom(shouldReduceMotion() ? "auto" : "smooth");
  }, [followSignal]);

  useEffect(() => {
    setIsNearBottom(true);
    pendingPrependRef.current = null;
    loadingOlderRef.current = false;
    requestAnimationFrame(() => {
      const container = scrollRef.current;
      if (container) lastScrollTopRef.current = container.scrollTop;
      scrollToBottom("auto");
    });
  }, [conversationId]);

  useEffect(() => {
    if (!isNearBottom) return;
    scrollToBottom(shouldReduceMotion() ? "auto" : "smooth");
  }, [messages, thinking, unrepresentedThinkingTools, isNearBottom]);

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
    setIsNearBottom(false);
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
          const { scrollTop, scrollHeight, clientHeight } = container;
          // 过滤首屏渲染和自动置底产生的 scroll，只响应用户向上滚动。
          const scrollingUp = scrollTop < lastScrollTopRef.current - 1;
          lastScrollTopRef.current = scrollTop;
          setIsNearBottom(scrollHeight - scrollTop - clientHeight < 150);
          if (scrollingUp && scrollTop <= 200) void loadOlderMessages();
        }}
        className="dialogue-timeline scrollbar-hide h-full overflow-y-auto"
      >
        <div
          className="mx-auto max-w-[780px] space-y-10 px-6"
          role="log"
          aria-label="对话消息"
        >
          {visibleMessages.map((item, index) => {
            const previous = visibleMessages[index - 1]
            const showTime = shouldShowMessageTimeSeparator(
              previous?.timestamp,
              item.timestamp,
            )
            return (
              <div key={item.id}>
                {showTime && item.timestamp ? (
                  <TimeSeparator time={formatTimeSeparator(item.timestamp)} />
                ) : null}
                <MessageErrorBoundary>
                  <Message
                    item={item}
                    agentId={item.role === "ai" ? item.agentId ?? agentId : undefined}
                    isLatest={index === visibleMessages.length - 1}
                    streamMode={streamMode}
                    characterOverride={roleplayCharacter}
                    onOpenLink={onOpenLink}
                    onSelectChoice={onSelectChoice}
                  />
                </MessageErrorBoundary>
              </div>
            )
          })}
          {historyLoading && messages.length === 0 && (
            <div className="flex justify-center">
              <LoaderCircle
                className="size-5 animate-spin text-(--dlg-text-muted)"
                aria-label="正在加载对话"
              />
            </div>
          )}
          {showThinking && thinking && (
            <Thinking
              character={
                roleplayCharacter ??
                dialogueCharacters.byId[thinking] ??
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
            />
          )}
        </div>
      </div>

      {!isNearBottom && (
        <DialogueIconButton
          icon={ArrowDown}
          label="回到最新消息"
          onClick={() => {
            setIsNearBottom(true);
            scrollToBottom();
          }}
          size="lg"
          className="dialogue-scroll-bottom-btn absolute right-8 z-40 border border-(--dlg-border) bg-(--dlg-surface) backdrop-blur-md"
        />
      )}
    </>
  );
}
