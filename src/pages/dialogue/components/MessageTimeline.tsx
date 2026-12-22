import {
  Component,
  Fragment,
  useCallback,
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
import { applyReasoningVisibility } from "../utils/dialogue-data";
import { visibleReasoning } from "../utils/reasoning-display";
import Message from "./Message";
import FileChangeCard from "./FileChangeCard";
import { useTurnFileChanges } from "@/services/recent-file-changes";
import Thinking, { ProcessStageRows } from "./Thinking";
import {
  describeRunningTool,
  isInternalTool,
  isSupersededTool,
} from "./MessageBubble";
import type { ProcessStage, ToolRecord } from "../types";
import {
  isInteractionTool,
  type InteractionResult,
} from "@/services/interaction-tools";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import TimeSeparator from "./TimeSeparator";
import ModelSwitchNotice from "./ModelSwitchNotice";
import {
  formatTimeSeparator,
  shouldShowMessageTimeSeparator,
} from "../utils/format";
import {
  dialogueMessageKey,
  dialogueMessageText,
  isPunctuationOnlyRepeat,
} from "../utils/dialogue-data";
import { repairToolTurnOrder } from "../utils/history";
import { useChatScroll } from "../hooks/useChatScroll";
import MessageRail, { type MessageRailItem } from "./MessageRail";
import { IMAGE_TOOL_NAMES } from "@/services/image-tools";
import { VIDEO_TOOL_NAMES } from "@/services/video-tools";
import { isSilentDesktopVisionTool } from "@/services/desktop-vision";
import {
  describePlaceholderActivity,
  formatStageDuration,
  placeholderStageRows,
  toolStageRows,
} from "../utils/process-stage";
import { useInteractionSnapshot } from "@/services/interaction-tools";

/** 向上滚动到距离顶部 320px 时发起分页，不等真正到顶。 */
const HISTORY_LOAD_DISTANCE_FROM_TOP = 320;
/**
 * 内容不足一屏时，滚动触发器永远不可能命中（没有可滚动距离），
 * 打开会话就先自动补页。每次进入会话最多补这么多页，避免一上来把
 * 上百条历史全部拉下来；用户继续滚动时会重新计数。
 */
const HISTORY_AUTO_FILL_MAX_PAGES = 3;
/** 距离底部这么近就认为「还在看最新消息」，前插历史时不要打断贴底。 */
const HISTORY_STICK_BOTTOM_DISTANCE = 24;
/**
 * 前插历史后维持视口的窗口。
 *
 * 只按「前插前后的高度差」校正一次是不够的：新插进来的消息里可能有图片、
 * 字体、折叠区在下一帧才完成布局，高度会继续涨，而 scrollTop 已经定死，
 * 用户看到的就是页面往下掉一截。这里在一段时间内反复校准同一个参照行，
 * 把后续每一次高度变化都抵消掉（Hermes / Telegram 也是这个做法）。
 */
const HISTORY_ANCHOR_HOLD_MS = 1200;
/** 参照行持续长高时不断延期，但最多守这么久，避免用户手动滚动后还被粘住。 */
const HISTORY_ANCHOR_MAX_MS = 3600;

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

/**
 * 空壳 AI 消息：正文、图片、推理、搜索都没有，工具记录也全都是「不会渲染成卡片」
 * 的那些。
 *
 * 这类消息渲染出来只剩「头像 + 角色名」一行，正文区全空，视觉上就是一段
 * 莫名其妙的空隙。它的来源有四种：
 * 1. 发送时预建的空流式气泡（首字到达前一直空着）；
 * 2. 工具轮结束后提交的空正文消息（工具记录已经挪到下一轮）；
 * 3. 只有 ask_user_choice 且后面还有消息 —— Message 里会把这类工具从列表里
 *    滤掉（选择卡只认当轮），于是它同样只剩一个空消息头；
 * 4. 工具记录全部落在 ToolChips 的过滤条件里（内部编排工具、结果被新消息
 *    取代的调用），卡片区域同样是空的。
 * 判定必须和 ToolChips 实际会渲染的「行」一致：只要有一条会渲染成卡片，
 * 这条消息就要保留，否则会连工具卡一起丢掉。
 * 首字到达前的等待反馈由时间线末尾的「思考中」占位负责，这里整条不渲染。
 */
const EMPTY_PENDING_IDS: ReadonlySet<string> = new Set<string>()

function isBlankAiShell(
  item: DialogueMessage,
  hasLaterMessage: boolean,
  /** 正挂在交互快照里等待用户点击的 tool_call_id */
  pendingInteractionIds: ReadonlySet<string> = EMPTY_PENDING_IDS,
): boolean {
  if (item.role !== "ai") return false
  if (item.lines.join("").trim() !== "") return false
  if (item.imageUrl || item.reasoning || item.webSearch) return false
  return (item.tools ?? []).every(
    (tool) =>
      isSilentDesktopVisionTool(tool.name) ||
      isInternalTool(tool) ||
      isSupersededTool(tool) ||
      /*
       * 交互工具只有在「已经答复过」时才不再占位。
       * 仍在等待用户点击的那一次调用必须保留整条消息，否则选择卡会被
       * 连壳一起丢掉，输入框上却还挂着「等待你完成上方选择」。
       */
      (hasLaterMessage &&
        isInteractionTool(tool.name) &&
        tool.status !== "running" &&
        !pendingInteractionIds.has(tool.id)),
  )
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

/** 前插历史后用来「钉住」视口的参照信息。 */
interface HistoryAnchor {
  /** 前插前视口里第一条可见消息行的稳定 key；找不到该行时退回整体高度差 */
  key: string | null;
  /** 该行顶部相对滚动容器顶部的距离（前插前） */
  offset: number;
  /** 前插前的滚动尺寸，参照行被合并/替换时兜底 */
  height: number;
  top: number;
  /** 锚定起始时间与截止时间，用来越期自动交还控制权 */
  startedAt: number;
  deadline: number;
}

/** 按 key 找到消息行；key 可能含冒号等字符，直接遍历比对 dataset，避免选择器转义问题。 */
function findMessageRow(container: HTMLElement, key: string) {
  for (const row of container.querySelectorAll<HTMLElement>(
    "[data-message-row]",
  )) {
    if (row.dataset.messageRow === key) return row;
  }
  return null;
}

interface MessageTimelineProps {
  messages: DialogueMessage[];
  conversationId?: string;
  agentId?: number;
  thinking: DialogueCharacterId | null;
  thinkingReasoning?: string;
  /** 是否展示模型推理文本；工具和执行进度独立保留。 */
  showReasoning?: boolean;
  /** 重发一条没送达的发言 */
  onRetryMessage?: (text: string, messageId: number) => void;
  thinkingTools?: ToolRecord[];
  /** 生成过程时间线（准备 / 思考 / 组织回复 / 工具 / 检查内容） */
  thinkingStages?: ProcessStage[];
  /** 本轮开始时间，用于显示总耗时 */
  thinkingStartedAt?: number | null;
  /** 是否正在发送/等待回复：即使 thinking 暂时为空，也要有可见的等待占位 */
  sending?: boolean;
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
  /** 页面刷新打断执行、但服务端仍在等结果的工具：继续执行 */
  onResumeTools?: (tools: ToolRecord[]) => void;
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

/**
 * 等待占位右侧的实时耗时。
 * 单独成组件：整条时间线挂着全部消息，不能让「秒数」每 500ms 把整棵树重渲染一遍。
 */
function PlaceholderElapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // 100ms 一跳：文案精度是 0.1s，500ms 的刷新会让秒数像 0.5 一跳，
    // 看起来像卡住了。组件本身只是个数字，重渲染不牵扯消息列表。
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return (
    <span className="thinking-placeholder-elapsed">
      {formatStageDuration(Math.max(0, now - startedAt))}
    </span>
  );
}

/** 短句后面的三点波浪；外层 aria-label 已提供完整可读文本。 */
function WaveEllipsis() {
  return (
    <span className="thinking-placeholder-wave" aria-hidden="true">
      <i style={{ animationDelay: "0ms" }} />
      <i style={{ animationDelay: "140ms" }} />
      <i style={{ animationDelay: "280ms" }} />
    </span>
  );
}

/** 等待期那一行的三种内容：真实命令、工具动作、纯思考。 */
type LiveKind = "command" | "action" | "thinking";

/**
 * 推理文本在单行里的展示片段：压成一行，只留最新的一小段。
 *
 * 推理是流式长出来的，从头截只会停在这段话的开头；取尾部才看得出
 * 「它现在想到哪儿了」。去掉 markdown 记号，避免单行里出现零散的星号和井号。
 */
function reasoningTail(text: string, max = 46): string {
  const flat = visibleReasoning(text)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length <= max) return flat;
  return `…${flat.slice(-max)}`;
}

/**
 * 单行状态左边的指示点。
 *
 * 三种状态给三种视觉：出错的步骤红点、正在执行工具的动作脉冲、纯思考的静点
 * （思考态已经在用三点波浪做动效，这里再让点呼吸就是两套动画叠加）。
 */
function LiveStatusDot({ kind, errored }: { kind: LiveKind; errored: boolean }) {
  if (errored) {
    return (
      <span
        className="size-1.5 shrink-0 rounded-full bg-red-500"
        aria-hidden="true"
      />
    );
  }
  if (kind === "thinking") {
    return <span className="thinking-placeholder-status-dot" aria-hidden="true" />;
  }
  return (
    <span className="relative flex size-1.5 shrink-0" aria-hidden="true">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-accent)/60 motion-reduce:animate-none" />
      <span className="relative inline-flex size-1.5 rounded-full bg-(--color-accent)" />
    </span>
  );
}

export default function MessageTimeline({
  messages,
  conversationId = "",
  agentId,
  thinking,
  thinkingReasoning = "",
  showReasoning = true,
  onRetryMessage,
  thinkingTools = [],
  thinkingStages = [],
  thinkingStartedAt = null,
  sending = false,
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
  onResumeTools,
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
  const historyLoadBlockedRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  /** 本轮「自动补页」已经补了几页，用户重新滚动或换会话时归零。 */
  const historyAutoFillPagesRef = useRef(0);
  /** 上一次分页结束时的滚动位置；用户从这里再往上滚就重新放行。 */
  const historySettledTopRef = useRef(0);
  /** 上一次分页结束时的滚动尺寸，用于在新增内容后把视口锚回原位。 */
  const historyAnchorRef = useRef<HistoryAnchor | null>(null);
  /**
   * 工具轮合并后的稳定 key。
   *
   * 合并块此前用「这一轮第一条消息」当 key，向上翻页时如果这一轮跨了分页边界，
   * 首条消息会换成更早的那条，key 一变整块就重新挂载——展开的执行记录被收起、
   * 气泡重新排版，用户看到的就是一次跳动。这里记住每条消息第一次归入的 run key，
   * 翻页后继续沿用，节点原地更新。
   */
  const runKeyRegistryRef = useRef(new Map<string, string>());
  /** 分页请求通常 100ms 内就回来，闪现一下的转圈反而更晃眼，延迟一点再出。 */
  const [showHistorySpinner, setShowHistorySpinner] = useState(false);
  /** 从导航轨跳过去的那一条，闪一下让人确认「到了」。 */
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const {
    viewportRef: scrollRef,
    showScrollToBottom,
    isAtBottom,
    isScrollable,
    scrollToBottom,
    followIfNeeded,
    resetToBottom,
    stopFollowing,
  } = useChatScroll<HTMLDivElement>();

  /** 结束锚定，把滚动锚定的控制权还给浏览器（可重复调用）。 */
  const releaseHistoryAnchor = useCallback(() => {
    historyAnchorRef.current = null;
    const container = scrollRef.current;
    if (container) container.style.overflowAnchor = "";
  }, [scrollRef]);

  /**
   * 前插历史后的视口校准：把参照行钉回它原来的屏幕位置。
   *
   * 每次调用都会重新读一次参照行的位置，所以既能在前插的那一帧校正，也能在
   * 图片、字体、折叠区晚一帧完成布局时继续把差值抵消掉——不是只算一次高度差。
   */
  const applyHistoryAnchor = useCallback(() => {
    const anchor = historyAnchorRef.current;
    const container = scrollRef.current;
    if (!anchor || !container) return;
    if (performance.now() > anchor.deadline) {
      releaseHistoryAnchor();
      return;
    }

    const row = anchor.key ? findMessageRow(container, anchor.key) : null;
    if (row) {
      const offset =
        row.getBoundingClientRect().top -
        container.getBoundingClientRect().top;
      const delta = offset - anchor.offset;
      // 亚像素级的抖动不动，否则会和浏览器自己的取整来回拉锯
      if (Math.abs(delta) >= 0.5) {
        container.scrollTop += delta;
        anchor.deadline = Math.max(
          anchor.deadline,
          Math.min(
            anchor.startedAt + HISTORY_ANCHOR_MAX_MS,
            performance.now() + 600,
          ),
        );
      }
      return;
    }

    // 参照行被合并或替换掉了（跨页的工具轮）：退回整体高度差，
    // 并把基线推到当前状态，让后续的增量还能继续校正。
    const grown = container.scrollHeight - anchor.height;
    if (grown === 0) return;
    container.scrollTop = anchor.top + grown;
    anchor.height = container.scrollHeight;
    anchor.top = container.scrollTop;
  }, [releaseHistoryAnchor, scrollRef]);

  /** 记录前插前的参照行，并接管锚定（关闭浏览器原生滚动锚定，避免两边同时修）。 */
  const beginHistoryAnchor = useCallback(
    (container: HTMLElement) => {
      const viewportTop = container.getBoundingClientRect().top;
      let anchorKey: string | null = null;
      let offset = 0;
      for (const row of container.querySelectorAll<HTMLElement>(
        "[data-message-row]",
      )) {
        const rect = row.getBoundingClientRect();
        if (rect.bottom <= viewportTop) continue;
        anchorKey = row.dataset.messageRow ?? null;
        offset = rect.top - viewportTop;
        break;
      }
      const now = performance.now();
      historyAnchorRef.current = {
        key: anchorKey,
        offset,
        height: container.scrollHeight,
        top: container.scrollTop,
        startedAt: now,
        deadline: now + HISTORY_ANCHOR_HOLD_MS,
      };
      container.style.overflowAnchor = "none";
    },
    [],
  );
  const visibleMessages = useMemo(
    () => mergeAdjacentToolMessages(repairToolTurnOrder(messages)),
    [messages],
  );
  /** 只用来驱动「自动补页」重新评估，不参与渲染。 */
  const messageCount = messages.length;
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

    /** 这一轮已经用掉的 key，避免两条不同的 run 撞到同一个 key。 */
    const usedRunKeys = new Set<string>();
    /**
     * 找这一轮可沿用的 key：成员里任意一条已经在 registry 里登记过，就继续用它。
     * 没有登记过（新的一轮）才按首条消息新建，并登记所有成员。
     */
    const resolveRunKey = (): string => {
      const memberKeys = assistantRun.map(dialogueMessageKey);
      const inherited = memberKeys
        .map((key) => runKeyRegistryRef.current.get(key))
        .find((key): key is string => Boolean(key) && !usedRunKeys.has(key!));
      const runKey = inherited ?? `run-${memberKeys[0]}`;
      usedRunKeys.add(runKey);
      for (const key of memberKeys) {
        runKeyRegistryRef.current.set(key, runKey);
      }
      // 长时间聊天会一直累积；超过阈值就只保留本轮登记，避免无界增长
      if (runKeyRegistryRef.current.size > 4000) {
        runKeyRegistryRef.current.clear();
        for (const key of memberKeys) {
          runKeyRegistryRef.current.set(key, runKey);
        }
      }
      return runKey;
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

      /*
       * 一轮工具执行在界面上要像 Codex / Hermes 那样「边做边说」：
       *   旁白一句 → 这一步的工具记录 → 再旁白 → 再记录 → 最后的答复
       * 而不是把所有轮次的工具全汇总到最后一个气泡上方的同一个「执行记录」块。
       *
       * 所以这里不再把整个 assistantRun 折成一条：旁白消息（有正文）各自独立
       * 成条，紧跟在它后面的那条无正文工具轮只挂自己这一轮的工具。合并只保留
       * 一处——用户能看到的对话内容不变，只是工具记录重新分散回它真正发生的
       * 位置，检索/翻页也能按轮次对照。
       */
      const runKey = resolveRunKey();
      const finalStreaming = assistantRun.some(
        (message) => message.streaming === true,
      );
      // 逐条接管工具：每条消息只拿到「本轮尚未被认领」的记录，顺序与执行一致。
      const rows = assistantRun.map((message) => {
        const tools = claimTools(message.tools);
        const lines = message.lines
          .map((line) => line.trim())
          .filter(Boolean);
        return { message, tools, lines };
      });

      /*
       * 每一轮各自成段，不再并回上一块。
       *
       * 之前这里会把「没有旁白的工具轮」合并到上一段，于是历史里一个回合的
       * 十几轮调用又被折回同一处，和实时流的表现不一致。现在只丢弃真正空的行
       * （既没有文字也没有工具），其余按发生顺序各占一段，执行记录因此分散在
       * 它实际发生的位置。
       */
      const narrowed = rows.filter(
        (row) => row.lines.length > 0 || row.tools.length > 0,
      );

      narrowed.forEach((row, rowIndex) => {
        const latestReasoning = row.message.reasoning?.trim()
          ? row.message.reasoning
          : undefined;
        result.push({
          ...row.message,
          /*
           * key 必须跨分页稳定：一轮的消息 ID 会随分页变化，沿用 registry 里
           * 登记的 runKey 再加轮内序号，展开的执行记录才不会在每轮被收起。
           */
          key: `${runKey}-${rowIndex}`,
          lines: row.lines,
          tools: row.tools.length > 0 ? row.tools : undefined,
          reasoning: showReasoning ? latestReasoning : undefined,
          streaming: finalStreaming && rowIndex === narrowed.length - 1,
          /* 同一回合拆出来的后续段落不再重复「头像 + 名字」，只留内容。 */
          continuedFromPrevious: rowIndex > 0,
        });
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
   * 真正会渲染出来的消息。空壳消息整条剔除，前后关系（时间分隔、
   * 「最后一条是否带工具块」）都按这个序列算，否则会和实际画面错位。
   */
  /*
   * 正在等待用户点击的交互调用：这些 tool_call_id 必须让所在消息保留下来，
   * 否则选择卡会随「空壳消息」一起被剔除，输入框却仍提示「等待你完成上方选择」。
   */
  const interactionSnapshot = useInteractionSnapshot()
  const pendingInteractionIds = useMemo(
    () => new Set(Object.keys(interactionSnapshot.pending)),
    [interactionSnapshot.pending],
  )
  const renderedMessages = useMemo(
    () =>
      displayMessages.filter(
        (item, index) =>
          !isBlankAiShell(
            item,
            index < displayMessages.length - 1,
            pendingInteractionIds,
          ),
      ),
    [displayMessages, pendingInteractionIds],
  );
  const unrepresentedThinkingTools = useMemo(
    () => filterThinkingToolsByMessages(thinkingTools, visibleMessages),
    [visibleMessages, thinkingTools],
  );
  const unrepresentedThinkingReasoning = useMemo(
    () => showReasoning
      ? filterThinkingReasoningByMessages(thinkingReasoning, visibleMessages)
      : "",
    [showReasoning, thinkingReasoning, visibleMessages],
  );
  /*
   * 等待区直接消费本轮累计的工具记录，而不是只挑「还没写进消息」的。
   *
   * 工具轮会把记录同步写进中间消息，供历史回放和消息内执行记录使用；但生成
   * 期间状态区一旦接管，消息里的执行记录就会隐藏（避免同一步显示两遍）。
   * 若这里仍按消息去重，等待区也会一起变空，用户只剩一句「让我想想…」。
   *
   * 静默的桌面观察类工具不展示（内部动作）；图片/视频工具有自己的占位槽位，
   * 排除掉避免同一件事说两遍。同一 tool_call_id 以最后一条状态为准。
   */
  const placeholderTools = useMemo(() => {
    const visible = thinkingTools.filter(
      (tool) =>
        !isInternalTool(tool) &&
        !isSilentDesktopVisionTool(tool.name) &&
        !IMAGE_TOOL_NAMES.has(tool.name) &&
        !VIDEO_TOOL_NAMES.has(tool.name),
    );
    const byKey = new Map<string, ToolRecord>();
    for (const tool of visible) {
      byKey.set(toolRecordKey(tool), tool);
    }
    return Array.from(byKey.values());
  }, [thinkingTools]);
  /*
   * 等待气泡的正文文案只认「正在跑」的那一个，否则会拿一条早就结束的
   * 记录当当前动作，出现「让我看看…」挂着一个已完成的工具名。
   */
  const placeholderToolStages = useMemo(
    () => toolStageRows(placeholderTools),
    [placeholderTools],
  );
  const runningPlaceholderTools = useMemo(
    () => placeholderTools.filter((tool) => tool.status === "running"),
    [placeholderTools],
  );
  const activePlaceholderToolKeys = useMemo(
    () => new Set(placeholderTools.map(toolRecordKey)),
    [placeholderTools],
  );
  /*
   * 普通生成过程只放在输入框上方的固定状态位里。若同时挂进消息时间线，
   * 「思考中」面板会在首字到达时整块消失，正文再挂进来，时间线高度先缩
   * 后涨；即使贴着底部，也会看到一次明显的跳页。只有等待用户确认/选择
   * 的交互卡必须留在时间线里，因为它是本轮继续生成的阻塞内容。
   */
  const hasUnrepresentedInteraction = unrepresentedThinkingTools.some(
    (tool) => isInteractionTool(tool.name),
  );
  const hasLiveProcessContent =
    (showReasoning && unrepresentedThinkingReasoning.trim() !== "") ||
    thinkingStages.some(
      (stage) =>
        stage.key === "decision" ||
        stage.status === "active" ||
        stage.status === "error",
    );
  const showThinking =
    hasUnrepresentedInteraction &&
    shouldShowThinkingPanel(
      thinking,
      false,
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
        reasoning={showReasoning ? unrepresentedThinkingReasoning : ""}
        tools={unrepresentedThinkingTools}
        stages={thinkingStages}
        startedAt={thinkingStartedAt}
        hideAvatar={storyMode}
      />
    ) : null;

  /*
   * 思考中占位：用户发出消息后、首字（或交互卡）到达前，右侧必须有一个
   * 「对方正在思考」的气泡。否则这段时间界面完全空白，用户会以为消息没发出去
   * 或者出错了。首字一到就隐藏，由正文气泡接管，不改变消息区布局节奏。
   */
  const lastDisplayMessage = renderedMessages[renderedMessages.length - 1];
  const hasStreamingText =
    lastDisplayMessage?.role === "ai" &&
    lastDisplayMessage.streaming === true &&
    lastDisplayMessage.lines.join("").trim() !== "";
  /*
   * 正文首字到达后，模型往往还在继续输出推理；这些推理要等整轮收尾才会
   * 挂到气泡上。若首字一到就把等待占位整块撤掉，中间这段推理就完全没有
   * 落点，用户只能等回复结束才看到「思考过程」。所以只要还有没被任何消息
   * 承载的实时推理，就让等待占位继续存在，把单行状态里那段推理一直跟到
   * 收尾移交为止。去重由 filterThinkingReasoningByMessages 保证，收尾后
   * 消息带上 reasoning，这里自动变空、占位自然收起，不会重复显示。
   */
  const hasLiveReasoning = unrepresentedThinkingReasoning.trim() !== "";
  /* 正文已经在流式输出：占位不再重复头像和名字，这一行只说还在继续的推理。 */
  const placeholderReasoningOnly = hasStreamingText && hasLiveReasoning;
  /*
   * 最后一条可渲染的 AI 消息是否真的会把「头像 + 名称」画出来。
   *
   * 不能只看「是 ai」：状态区接管本回合过程时，Message 会把还没有正文的
   * 消息整条返回 null（过程都搬到了占位区），画面上一个头像都没有。
   * 这时占位区必须自己把头像和名字带上，否则等待态只剩几行裸步骤。
   *
   * 判定口径与 Message 的 hasVisibleTurnBody 对齐：有正文行、图片、联网
   * 摘要、语音通话、交互卡或图片/视频占位，才算它自己渲染了头部。
   */
  const lastMessageHasToolBlock = Boolean(
    lastDisplayMessage &&
      lastDisplayMessage.role === "ai" &&
      (lastDisplayMessage.lines.join("").trim() !== "" ||
        lastDisplayMessage.imageUrl ||
        lastDisplayMessage.webSearch ||
        lastDisplayMessage.voiceCall ||
        (lastDisplayMessage.tools ?? []).some(
          (tool) =>
            isInteractionTool(tool.name) ||
            ((IMAGE_TOOL_NAMES.has(tool.name) ||
              VIDEO_TOOL_NAMES.has(tool.name)) &&
              tool.status === "running"),
        )),
  );
  const placeholderCharacter =
    roleplayCharacter ??
    (thinking ? dialogueCharacters.byId[thinking] : undefined) ??
    fallbackCharacter;
  /*
   * 占位气泡要回答的是「现在在执行什么」，只写一个「思考中」等于什么都没说：
   * 用户等十几秒，看不出是在读记忆、在调用工具，还是模型已经在出字。
   * 具体文案由 describePlaceholderActivity 决定，这里只负责取数据。
   */
  const placeholderActivity = useMemo(
    () =>
      describePlaceholderActivity(
        placeholderToolStages,
        runningPlaceholderTools,
      ),
    [placeholderToolStages, runningPlaceholderTools],
  );
  const thinkingPlaceholderLabel = placeholderActivity.label;
  const thinkingPlaceholderHeadline = thinkingPlaceholderLabel.replace(
    /[…\s]+$/,
    "",
  );
  const thinkingPlaceholderDetail = placeholderActivity.detail;
  const thinkingPlaceholderTrail = placeholderActivity.trail;
  /*
   * 等待期第一行回答「现在在执行什么」：正在跑的工具优先，命令类工具铺出
   * 真实命令行；没有工具在跑就显示等待文案（「让我想想…」）。
   * 模型在输出推理时，把最新的一小段挂在后面当次要信息。
   *
   * 下面还会铺一份走到现在的步骤（打勾 + 耗时），因为首字到达前消息里的
   * 「执行记录」还是空的，只看一行看不出后端到底做了哪几步、各花了多久。
   */
  const liveReasoning = useMemo(
    () => showReasoning ? reasoningTail(unrepresentedThinkingReasoning) : "",
    [showReasoning, unrepresentedThinkingReasoning],
  );
  const liveRunningTool =
    runningPlaceholderTools[runningPlaceholderTools.length - 1];
  const liveRunning = liveRunningTool
    ? describeRunningTool(liveRunningTool)
    : null;
  const liveKind: LiveKind = placeholderReasoningOnly
    ? "thinking"
    : liveRunning
      ? liveRunning.kind === "command"
        ? "command"
        : "action"
      : "thinking";
  const livePrimary = placeholderReasoningOnly
    ? liveReasoning || thinkingPlaceholderHeadline
    : liveRunning
      ? liveRunning.text
      : liveReasoning || thinkingPlaceholderHeadline;
  /*
   * 正文已经在流式输出时，这一行就只说推理：再让状态行说一遍「正在打字」，
   * 和旁边正在长的那段正文是同一条信息。
   * 已经有推理正文时，不再前面挂「让我想想」。那几个字会先被截成「让我...」，
   * 真正在想的内容反而被挤到后面。
   */
  const showingThought = !liveRunning && liveReasoning !== "";
  const liveNote = showingThought || placeholderReasoningOnly ? "" : liveReasoning;
  /*
   * 内容切换的动画钥匙：换工具、换阶段才重放一次入场。
   * 钥匙里刻意不放命令原文和推理片段——这两者会随流式输出不停变，放进去就是
   * 每来一个字重放一次动画，整行一直在闪。
   */
  const liveKey = `${liveKind}:${
    liveRunningTool?.id || thinkingPlaceholderLabel
  }`;
  /*
   * 本轮已经走过的步骤，排在状态行下面。
   *
   * 进行中的那一步由上面一行表达（措辞更口语，带着三点波浪），筛选规则和
   * 合并规则都在 placeholderStageRows 里，这里只负责取数。
   */
  const placeholderStepsRef = useRef<HTMLDivElement>(null);
  /*
   * 步骤比限高还多时，让最新推入的那一条始终留在视野里；
   * 只动这层滚动容器，不牵动整条消息列表。
   */
  const placeholderStepsSignature = useMemo(
    () =>
      placeholderToolStages
        .map((stage) => `${stage.key}:${stage.status}`)
        .join("|"),
    [placeholderToolStages],
  );
  useEffect(() => {
    const list = placeholderStepsRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [placeholderStepsSignature]);
  const placeholderStepRows = useMemo(
    () => placeholderStageRows(placeholderToolStages, runningPlaceholderTools),
    [placeholderToolStages, runningPlaceholderTools],
  );
  /*
   * 图片生成工具正在跑时，消息里已经有「正在生成图片…」占位；
   * 这时再显示「思考中」会和它来回抢位置，表现就是两个占位反复闪现。
   */
  const hasRunningImageTool =
    lastDisplayMessage?.role === "ai" &&
    (lastDisplayMessage.tools ?? []).some(
      (tool) => IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "running",
    );
  const hasRunningVideoTool =
    lastDisplayMessage?.role === "ai" &&
    (lastDisplayMessage.tools ?? []).some(
      (tool) => VIDEO_TOOL_NAMES.has(tool.name) && tool.status === "running",
    );
  const showThinkingPlaceholder =
    (Boolean(thinking) || sending) &&
    (!hasStreamingText || hasLiveReasoning) &&
    !showThinking &&
    !hasUnrepresentedInteraction &&
    !hasRunningImageTool &&
    !hasRunningVideoTool;
  /*
   * 本回合的过程是否已经由这条状态区承载。
   *
   * 承载期间消息里那份「执行记录」和底部的耗时/积分行都要让位：
   * 状态区已经把「现在在做什么」和走过的步骤列成一条时间线，
   * 再在消息里摆一遍同样的执行记录、再挂一行独立的秒表，就是三块内容
   * 说同一件事。用没有延迟的判定（showThinkingPlaceholder）而不是
   * placeholderVisible，避免那 300ms 防闪窗口里先冒出来又收回去。
   */
  const statusAreaActive = showThinkingPlaceholder || showThinking;
  /*
   * 占位延迟出现：工具轮里 stream 结束/下一轮开始之间状态会短暂跳变，
   * 直接跟随会闪一下。停 300ms 再显示，条件一不满足立刻收起。
   */
  const [placeholderVisible, setPlaceholderVisible] = useState(false);
  /** 本轮被改过的文件（脚本类工具靠主进程回扫，写文件工具自己带）。 */
  const turnFileChanges = useTurnFileChanges(conversationId);
  useEffect(() => {
    if (!showThinkingPlaceholder) {
      setPlaceholderVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setPlaceholderVisible(true), 300);
    return () => window.clearTimeout(timer);
  }, [showThinkingPlaceholder]);

  /*
   * 最后一条消息已经有「头像 + 名称」时，等待文案挂到这条消息的头部名称后面，
   * 不再在列表末尾另起一行。没有消息头时仍走下方独立的占位行。
   */
  /*
   * 头部等待状态只在「这段对话还没有拆成多行」时使用。
   *
   * 一个回合被拆成「旁白 → 执行记录 → 答复」多行后，挂到某一行头部会
   * 落进两组标签之间，变成一段不知道属于谁的状态；这种情况交给列表末尾的
   * 独立占位行，视觉上始终在整轮内容的下方。
   */
  const headerStatusAllowed =
    placeholderVisible &&
    lastMessageHasToolBlock &&
    !storyMode &&
    /* 有步骤要铺时留在列表末尾的独立占位区：挂在名字行后面就只有一行字，
       这一步到那一步做了多久全看不见。 */
    placeholderStepRows.length === 0 &&
    /* 正在跑命令时也走完整占位区：`$ 命令行` 挂在名字行后面会被截断。 */
    liveRunning?.kind !== "command" &&
    !(lastDisplayMessage && "continuedFromPrevious" in lastDisplayMessage && lastDisplayMessage.continuedFromPrevious === true);
  const placeholderHeaderStatus =
    headerStatusAllowed ? (
      <span
        className="thinking-placeholder-status thinking-placeholder-status-inline"
        role="status"
        aria-live="polite"
        aria-label={`${thinkingPlaceholderLabel}，${thinkingPlaceholderDetail}`}
      >
        <span
          className="thinking-placeholder-status-dot"
          aria-hidden="true"
        />
        <span className="thinking-placeholder-label">
          {thinkingPlaceholderHeadline}
          <WaveEllipsis />
        </span>
        {/* 挂在名字行后面时，这一行就是本回合唯一的秒表：消息底部的
            耗时/积分行已经让位给状态区，这里必须自己带上计时。 */}
        {thinkingStartedAt !== null && (
          <PlaceholderElapsed startedAt={thinkingStartedAt} />
        )}
      </span>
    ) : undefined;

  /**
   * 右侧导航轨的条目：一条可见消息一根刻度。
   * 摘要在渲染层截断，避免把整段正文塞进 DOM。
   */
  const railItems = useMemo<MessageRailItem[]>(
    () =>
      renderedMessages.map((item) => {
        const speaker =
          item.role === "user"
            ? "我"
            : item.role === "narration"
              ? item.notice
                ? "提示"
                : "旁白"
              : item.speakerName?.trim() ||
                (roleplayCharacter && characterOverrideScope === "conversation"
                  ? roleplayCharacter.name
                  : "") ||
                "角色";
        const text = dialogueMessageText(item).replace(/\s+/g, " ").trim();
        return {
          key: dialogueMessageKey(item),
          role: item.role,
          speaker,
          label: text.slice(0, 120) || "[空消息]",
          ...(item.timestamp ? { timestamp: item.timestamp } : {}),
        };
      }),
    [characterOverrideScope, renderedMessages, roleplayCharacter],
  );

  const handleRailJump = useCallback((key: string) => {
    setFlashKey(key);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setFlashKey(null);
    }, 1400);
  }, []);

  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    },
    [],
  );

  useLayoutEffect(() => {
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

  useLayoutEffect(() => {
    loadingOlderRef.current = false;
    historyLoadBlockedRef.current = false;
    historyAutoFillPagesRef.current = 0;
    // 换会话时必须连「关闭原生锚定」的内联样式一起撤掉，
    // 否则新会话会一直带着 overflow-anchor: none。
    releaseHistoryAnchor();
    runKeyRegistryRef.current.clear();
    lastScrollTopRef.current = Number.MAX_SAFE_INTEGER;
    resetToBottom();
  }, [conversationId, releaseHistoryAnchor, resetToBottom]);

  useLayoutEffect(() => {
    // 前插历史：先按参照行把视口钉回原位，再判断是否需要贴底。
    // 必须在浏览器绘制前完成，否则新增内容会先画出来、下一帧才回滚，就是一次跳页。
    applyHistoryAnchor();
    followIfNeeded("auto");
  }, [
    messages,
    thinking,
    unrepresentedThinkingTools,
    thinkingStages,
    thinkingReasoning,
    applyHistoryAnchor,
    followIfNeeded,
  ]);

  // 输入区/队列面板高度变化会改变滚动容器可视高度；贴底时同步补一次。
  // 同时监听内容本身：流式文字、图片加载都会长高，不跟着补就会停在半路。
  useEffect(() => {
    const container = scrollRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const keepViewport = () => {
      // 历史前插后的晚布局（图片、字体、折叠区）在绘制前再校准一次
      applyHistoryAnchor();
      followIfNeeded("auto");
    };
    const observer = new ResizeObserver(keepViewport);
    observer.observe(container);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [applyHistoryAnchor, followIfNeeded, scrollRef]);

  /*
   * 打字效果和 Markdown 节流会在消息组件内部更新文本节点，父级 messages
   * 引用不一定变化。MutationObserver 在浏览器绘制前补上这次贴底，避免
   * ResizeObserver 晚一帧才修正，产生逐行上跳。
   */
  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      applyHistoryAnchor();
      followIfNeeded("auto");
    });
    observer.observe(content, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [applyHistoryAnchor, followIfNeeded]);

  /*
   * 用户一动手就把滚动权交还给他：锚定只负责抵消「这次前插带来的位移」，
   * 不能把用户自己的滚动拽回去。
   */
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const release = () => releaseHistoryAnchor();
    container.addEventListener("wheel", release, { passive: true });
    container.addEventListener("touchstart", release, { passive: true });
    container.addEventListener("pointerdown", release, { passive: true });
    window.addEventListener("keydown", release);
    return () => {
      container.removeEventListener("wheel", release);
      container.removeEventListener("touchstart", release);
      container.removeEventListener("pointerdown", release);
      window.removeEventListener("keydown", release);
    };
  }, [releaseHistoryAnchor, scrollRef]);

  useEffect(() => {
    if (!historyLoadingOlder) {
      setShowHistorySpinner(false);
      return;
    }
    const timer = window.setTimeout(() => setShowHistorySpinner(true), 150);
    return () => window.clearTimeout(timer);
  }, [historyLoadingOlder]);

  const loadOlderMessages = async (allowAutoBurst = false) => {
    const container = scrollRef.current;
    if (
      !container ||
      !historyHasMore ||
      historyLoadingOlder ||
      loadingOlderRef.current ||
      (!allowAutoBurst && historyLoadBlockedRef.current) ||
      !onLoadOlder
    ) {
      return;
    }

    loadingOlderRef.current = true;
    historyLoadBlockedRef.current = true;
    /*
     * 已经在底部时（首屏内容不足一屏的自动补页）不要打断贴底：前插的内容在
     * 视口上方，长度还会随图片/字体继续涨，只要跟随状态还在，ResizeObserver
     * 会把它一直补到底部。打断贴底反而会先停在半路再被补一次，那才是跳页。
     *
     * 不在底部时记下「用户正在读的第一行」，前插后把这一行钉回原来的屏幕位置。
     */
    const atBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight <=
      HISTORY_STICK_BOTTOM_DISTANCE;
    if (atBottom) {
      releaseHistoryAnchor();
    } else {
      beginHistoryAnchor(container);
      stopFollowing();
    }

    try {
      const loaded = await onLoadOlder();
      // 没取到东西时清掉锚点，别让下一次普通重渲染替一段并不存在的新内容调滚动位置
      if (!loaded) releaseHistoryAnchor();
      // 这一页几乎没长高（原始记录大多被后端过滤成工具轮，可见气泡没变多），
      // 内容仍然不足一屏。此时必须解除拦截，否则用户既滚不动、也再触发不了加载。
      if (loaded) {
        requestAnimationFrame(() => {
          const current = scrollRef.current;
          if (!current) return;
          applyHistoryAnchor();
          historySettledTopRef.current = current.scrollTop;
          if (
            current.scrollHeight - current.clientHeight <=
            HISTORY_LOAD_DISTANCE_FROM_TOP
          ) {
            historyLoadBlockedRef.current = false;
          }
        });
      }
    } finally {
      loadingOlderRef.current = false;
    }
  };

  /*
   * 内容不足一屏时自动补页。
   *
   * 一页分页按「50 条原始记录」取，工具调用密集的会话里这些记录会被后端
   * 合并成工具轮，最终可能只多出两三个气泡，甚至还不够铺满视口。容器一旦
   * 不可滚动，用户就永远滚不到「距顶部 320px」的触发位置，历史从此卡住 ——
   * 表现就是「数据太少，而且再也翻不出更早的对话」。
   */
  useEffect(() => {
    if (!historyHasMore || historyLoadingOlder) return;
    const container = scrollRef.current;
    if (!container) return;
    if (container.scrollHeight - container.clientHeight > 160) return;
    if (historyAutoFillPagesRef.current >= HISTORY_AUTO_FILL_MAX_PAGES) return;
    historyAutoFillPagesRef.current += 1;
    void loadOlderMessages(true);
    // messageCount 变化后重新评估：补完一页仍然不满一屏就继续补
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyHasMore, historyLoadingOlder, messageCount]);

  // 前插历史的视口校准已合并进上面的 messages 布局 effect（applyHistoryAnchor），
  // 不再在这里按高度差一次性回滚：那样只能抵消「这一帧」的长高，晚布局仍会跳。

  /*
   * 右侧刻度尺只在「内容能滚动且消息够多」时出现。它绝对定位在滚动容器
   * 右边缘，不参与文档流，所以内容必须主动让出一条右侧留白，否则窄窗口下
   * 图片（max-w-85%）会正好顶到刻度上，两者贴在一起甚至重叠。
   */
  const showRail = isScrollable && messages.length > 2;

  return (
    <>
      <div
        ref={scrollRef}
        onScroll={() => {
          const container = scrollRef.current;
          if (!container) return;
          const previousTop = lastScrollTopRef.current;
          const nextTop = container.scrollTop;
          lastScrollTopRef.current = nextTop;
          const scrollingUp = nextTop < previousTop - 1;
          if (nextTop > HISTORY_LOAD_DISTANCE_FROM_TOP + 120) {
            historyLoadBlockedRef.current = false;
            // 用户已经离开顶部区域，下一次「内容不足一屏」可以重新自动补页
            historyAutoFillPagesRef.current = 0;
          }
          // 上一次分页结束后，用户又主动往上滚了，就重新放行。
          // 不能只靠「滚动量超过 440px」解锁：内容只比视口高一点点时，
          // scrollTop 根本涨不到那个值，历史会永远卡住翻不出来。
          if (scrollingUp && nextTop < historySettledTopRef.current - 8) {
            historyLoadBlockedRef.current = false;
          }
          if (
            scrollingUp &&
            nextTop <= HISTORY_LOAD_DISTANCE_FROM_TOP &&
            !historyLoadBlockedRef.current
          ) {
            void loadOlderMessages();
          }
        }}
        className="dialogue-timeline h-full overflow-y-auto"
        data-at-bottom={isAtBottom ? "true" : "false"}
        data-scrollable={isScrollable ? "true" : "false"}
      >
        <div
          ref={contentRef}
          className={`space-y-2 pb-6 pt-1 ${
            showRail ? "dialogue-column dialogue-column--rail" : "dialogue-column"
          }`}
          role="log"
          aria-label="对话消息"
        >
          {renderedMessages.map((item, index) => {
            /*
             * 系统提示行（目前只有换模型）：不套气泡，画成一条居中分隔。
             * 放在最前面判断，后面的空壳过滤、头像、气泡逻辑都不适用于它。
             */
            if (item.role === "narration" && item.notice) {
              return (
                <div key={dialogueMessageKey(item)} data-message-row={dialogueMessageKey(item)}>
                  <ModelSwitchNotice text={item.text} tone={item.noticeTone} />
                </div>
              )
            }
            /*
             * 空壳消息在上面的 renderedMessages 里已经整条剔除：外层
             * data-message-row 的 div 即使内容为空，仍会被 space-y-5 分到
             * 一份间距，表现就是「角色名」和下方思考中之间多出一段空白。
             * 这里再兜一次底，防止 renderOverride 之类绕过过滤。
             */
            if (
              isBlankAiShell(
                item,
                index < renderedMessages.length - 1,
                pendingInteractionIds,
              )
            ) {
              return null
            }
            // 必须取自 renderedMessages：合并工具轮后它比 visibleMessages 短，
            // 用同一个 index 去索引 visibleMessages 会错位到别的消息上。
            const previous = renderedMessages[index - 1]
            // 同一回合拆出的后续段落紧跟上一段，不是新消息：不再插一条时间分隔，
            // 否则「旁白 → 工具 → 旁白」每一小段都会带一行 09:10。
            const showTime =
              !(item.role === "ai" && item.continuedFromPrevious === true) &&
              shouldShowMessageTimeSeparator(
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
            /* 本回合的工具已经在状态区逐条列出；这条消息若也挂着同一批
               工具记录，就临时隐藏消息内的执行记录，避免同一步重复两遍。 */
            const messageHasActiveTurnTools =
              item.role === "ai" &&
              (item.tools ?? []).some((tool) =>
                activePlaceholderToolKeys.has(toolRecordKey(tool)),
              )
            return (
              <Fragment key={dialogueMessageKey(item)}>
                {/* data-message-row 的值是这条消息的稳定 key：前插历史后靠它找回
                    「用户正在读的那一行」，把视口钉在原位；导航轨跳转也按它定位。 */}
                <div
                  data-message-row={dialogueMessageKey(item)}
                  className={
                    flashKey === dialogueMessageKey(item)
                      ? "dialogue-row-flash"
                      : undefined
                  }
                >
                  {showTime && item.timestamp ? (
                    <TimeSeparator time={formatTimeSeparator(item.timestamp)} />
                  ) : null}
                  <MessageErrorBoundary>
                    {override ?? (
                      <Message
                        item={applyReasoningVisibility(item, showReasoning)}
                        agentId={item.role === "ai" ? item.agentId ?? agentId : undefined}
                        isLatest={index === renderedMessages.length - 1}
                        hasLaterMessage={index < renderedMessages.length - 1}
                        streamMode={streamMode}
                        onRetryMessage={onRetryMessage}
                        characterOverride={characterOverride}
                        storyMode={storyMode}
                        knownSpeakerNames={knownStorySpeakers}
                        onOpenLink={onOpenLink}
                        onSelectChoice={onSelectChoice}
                        onResolveInteraction={onResolveInteraction}
                        onResumeTools={onResumeTools}
                        onEditMessage={onEditMessage}
                        editDisabled={editDisabled}
                        liveStatus={
                          index === renderedMessages.length - 1
                            ? placeholderHeaderStatus
                            : undefined
                        }
                        /* 本回合还没结束（含工具执行期间）：最后一条消息的秒表继续走，
                           不要因为它在等工具就定格成「耗时 6.2s」不动。 */
                        turnActive={
                          index === renderedMessages.length - 1 &&
                          (Boolean(thinking) || sending)
                        }
                        /* 一个回合被拆成「旁白 + 工具 + 答复」多条后，耗时/积分只该在
                           最后一条上出现，否则每段都挂一行「耗时 6.2s」重复又跳。 */
                        showCostMeta={index === renderedMessages.length - 1}
                        /* 状态区正在承载本回合的过程：这条消息里的执行记录先让位，
                           过程统一由状态区那条时间线表达。 */
                        statusAreaActive={
                          statusAreaActive &&
                          (index === renderedMessages.length - 1 ||
                            messageHasActiveTurnTools)
                        }
                      />
                    )}
                  </MessageErrorBoundary>
                  {item.role === "ai" && item.tools?.length ? (
                    <div className="pl-10 pr-2">
                      <FileChangeCard
                        tools={item.tools}
                        files={
                          index === renderedMessages.length - 1
                            ? turnFileChanges
                            : undefined
                        }
                      />
                    </div>
                  ) : null}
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
          {placeholderVisible && !placeholderHeaderStatus && (
            <div
              data-message-row="thinking-placeholder"
              className={
                lastMessageHasToolBlock || !placeholderCharacter
                  /* 与 AI 消息同一条左边缘：头像 32px + gap 8px = 40px。
                     之前用 pl-11（44px）比正文气泡右移了 4px。
                     群聊首发言人未确定时没有头像列，也用同一条左边缘，
                     等头像/名字补上后状态行不会左右跳。 */
                  ? "pl-10"
                  : "flex items-start gap-2"
              }
              role="status"
              aria-live="polite"
              /* 视觉上是「状态行 + 步骤列表」，朗读时把「正在做什么 + 推理片段
                 + 已完成的步骤」一次说全，避免把信息砍掉。 */
              aria-label={`${livePrimary}${liveNote ? `；${liveNote}` : ""}${
                placeholderStepRows.length > 0
                  ? `；已完成：${placeholderStepRows
                      .filter((stage) => stage.status === "done")
                      .map((stage) => stage.label.replace(/[…\s]+$/, "").trim())
                      .filter(Boolean)
                      .join(" · ")}`
                  : thinkingPlaceholderTrail
                    ? `；已完成：${thinkingPlaceholderTrail}`
                    : ""
              }`}
            >
              {/* 正文流式期间不再重复头像和名字，头像和名字由正在打字的消息气泡承载；
                  群聊首发言人还没确定时没有角色可显示，先只铺状态，避免先显示一个
                  猜的成员、随后又换成真正发言的人。 */}
              {!placeholderReasoningOnly && !lastMessageHasToolBlock &&
                !storyMode &&
                placeholderCharacter &&
                (placeholderCharacter.avatarUrl ? (
                  <img
                    src={placeholderCharacter.avatarUrl}
                    alt={placeholderCharacter.name}
                    className="size-8 max-w-none shrink-0 rounded-md border border-(--dlg-border) object-cover"
                  />
                ) : (
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-md border border-(--dlg-border) text-[11px] font-medium text-white"
                    style={{
                      background: placeholderCharacter?.color || "#64748B",
                    }}
                    aria-hidden="true"
                  >
                    {(
                      placeholderCharacter?.avatar ||
                      placeholderCharacter?.name ||
                      "角"
                    ).slice(0, 1)}
                  </span>
                ))}
              <div className={lastMessageHasToolBlock ? "" : "min-w-0 flex-1"}>
                {!placeholderReasoningOnly &&
                  !lastMessageHasToolBlock &&
                  placeholderCharacter && (
                  <div className="thinking-placeholder-header">
                    {/* 名字颜色跟角色走，与 Message.tsx 的名字行一致；
                        没配颜色时退回 CSS 里的默认色。 */}
                    <span
                      className="thinking-placeholder-name"
                      style={
                        placeholderCharacter.color
                          ? { color: placeholderCharacter.color }
                          : undefined
                      }
                    >
                      {placeholderCharacter.name}
                    </span>
                    {thinkingStartedAt !== null && (
                      <PlaceholderElapsed startedAt={thinkingStartedAt} />
                    )}
                  </div>
                )}
                {/* 等待态直接裸排：不套气泡边框/底色/圆角/阴影，和执行记录一致。
                    宽度固定 75%，和消息内正文气泡的上限一致：首字到达后
                    「等待块 → 思考过程」切换时宽度不会跳，两种状态对齐同一列。 */}
                <div
                  className={
                    lastMessageHasToolBlock
                      ? "w-full max-w-[75%]"
                      : "mt-0.5 w-full max-w-[75%]"
                  }
                >
                  {/*
                   * 全部过程压在这一行里：指示点 + 当前动作（命令类铺真实命令行）
                   * + 最新一段推理 + 秒表。走过的步骤不再逐行铺开——一行随状态
                   * 滚动才读得出「正在做什么」，逐行打勾只会把等待屏撑满。
                   */}
                  <div className="thinking-live-line">
                    <LiveStatusDot
                      kind={liveKind}
                      errored={placeholderActivity.errored}
                    />
                    <span key={liveKey} className="thinking-live-text">
                      {liveKind === "command" && !placeholderReasoningOnly ? (
                        <>
                          <span className="thinking-live-prompt" aria-hidden="true">
                            $
                          </span>
                          <span className="thinking-live-command">
                            {livePrimary}
                          </span>
                        </>
                      ) : (
                        <span
                          className={
                            showingThought || placeholderReasoningOnly
                              ? "thinking-live-reasoning"
                              : "thinking-live-action"
                          }
                        >
                          {livePrimary}
                        </span>
                      )}
                    </span>
                    {liveNote !== "" && (
                      <span className="thinking-live-note">· {liveNote}</span>
                    )}
                    {liveKind === "thinking" && <WaveEllipsis />}
                    {/* 上面已经有名字行（带自己的秒表）时不再重复一份；
                        只有名字行没渲染的那种情况才在这里补计时。 */}
                    {lastMessageHasToolBlock && thinkingStartedAt !== null && (
                      <PlaceholderElapsed startedAt={thinkingStartedAt} />
                    )}
                  </div>
                  {/* 状态行下面是这一轮已经跑过的步骤：打勾 + 步骤名 + 耗时。
                      首字到达前消息里还没有执行记录，这里就是唯一能看到
                      「后端到底做了哪几步」的地方。限高滚动，最新一条始终可见。 */}
                  {placeholderStepRows.length > 0 && (
                    <div
                      ref={placeholderStepsRef}
                      className="scrollbar-hide mt-1 flex max-h-32 flex-col gap-1 overflow-y-auto pl-1"
                    >
                      <ProcessStageRows
                        rows={placeholderStepRows}
                        startedAt={thinkingStartedAt}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          {thinkingNode}
        </div>
      </div>

      {/*
        右侧消息导航轨：默认只是一列刻度（当前那条加长加深），悬停展开摘要列表，
        点任意一条跳到对应消息。绝对定位，不参与文档流，不会挤动消息区。
        内容不足一屏时没有「跳转」的意义，直接不渲染。
      */}
      {showRail && (
        <MessageRail
          items={railItems}
          viewportRef={scrollRef}
          onJump={handleRailJump}
        />
      )}

      {/*
        顶部加载提示：绝对定位的浮层，不占文档流。放进行内会在出现/消失时
        把整段消息顶上顶下，正好是「翻历史时页面跳一下」的来源之一。
      */}
      {historyLoadingOlder && showHistorySpinner && !isAtBottom && (
        <div
          className="pointer-events-none absolute left-1/2 top-2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-(--dlg-border) bg-(--dlg-panel) px-2.5 py-1 text-[11px] text-(--dlg-text-muted) shadow-sm backdrop-blur-md"
          role="status"
          aria-live="polite"
        >
          <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          正在加载更早的消息
        </div>
      )}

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

