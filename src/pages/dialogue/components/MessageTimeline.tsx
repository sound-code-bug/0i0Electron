import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { ArrowDown, LoaderCircle } from "lucide-react";
import {
  characters,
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
  return Boolean(
    thinking && (!hasStreamingContent || thinkingTools.length > 0),
  );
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
  /**
   * 是否已有正在流式输出的正文。
   * 正文一旦开始就由消息气泡承载，实时面板只负责「等待首字 / 思考中」，
   * 否则同一段内容会在气泡和面板里各渲染一遍。
   */
  const hasStreamingContent = messages.some((item) => {
    if (item.role === "user") return false;
    if (!item.streaming) return false;
    // 旁白先出现也算已有内容，此时不需要再挂一个等待指示
    if (item.role === "narration") return item.text.trim().length > 0;
    return item.lines.join("").trim().length > 0;
  });
  // 工具活动（尤其是审批）必须始终可见；正文已经流出时也不能把状态面板整块隐藏。
  const showThinking = shouldShowThinkingPanel(
    thinking,
    hasStreamingContent,
    thinkingTools,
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
  }, [messages, thinking, thinkingTools, isNearBottom]);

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
          {messages.map((item, index) => (
            <MessageErrorBoundary key={item.id}>
              <Message
                item={item}
                agentId={item.role === "ai" ? item.agentId ?? agentId : undefined}
                isLatest={index === messages.length - 1}
                streamMode={streamMode}
                characterOverride={roleplayCharacter}
                onOpenLink={onOpenLink}
                onSelectChoice={onSelectChoice}
              />
            </MessageErrorBoundary>
          ))}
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
              reasoning={thinkingReasoning}
              tools={thinkingTools}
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
