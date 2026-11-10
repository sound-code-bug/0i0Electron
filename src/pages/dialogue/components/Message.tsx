import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  FileText,
  Pencil,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  characters,
  type DialogueCharacter,
  type DialogueMessage,
} from "../data";
import type { ToolRecord } from "../types";
import DialogueIconButton from "./DialogueIconButton";
import ImageMessage from "./ImageMessage";
import ImagePreviewDialog from "@/components/composer/ImagePreviewDialog";
import { ToolChips } from "./MessageBubble";
import InteractionCard from "./InteractionCard";
import FallbackChoiceCard from "./FallbackChoiceCard";
import ReasoningBlock from "./ReasoningBlock";
import ToolProcessBlock from "./ToolProcessBlock";
import { splitToolProcess } from "../utils/split-tool-process";
import { markActionSpans, splitActionSegments } from "../utils/action-syntax";
import { parseSelfReport } from "@/services/persona/self-report";
import { normalizeMarkdownSource, SAFE_REHYPE_PLUGINS } from "@/utils/markdown";
import { attachUrl } from "@/utils/attach";
import { copyText } from "@/utils/clipboard";
import { extractToolHistoryReply } from "../utils/tool-history";
import { useStreamingText } from "@/hooks/use-streaming-text";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import {
  isInteractionTool,
  useInteractionSnapshot,
} from "@/services/interaction-tools";
import { extractFallbackChoices } from "../utils/fallback-choice";
import "../style/index.scss";

/**
 * 从正文里拆出 Markdown 图片。
 *
 * 图片不能塞在文字气泡里：气泡有边框和内边距，图会被框住。
 * 拆出来之后，文字走气泡、图片走独立块，两者互不共用容器。
 */
function extractMarkdownImages(text: string): {
  text: string;
  images: Array<{ url: string; alt: string }>;
} {
  const images: Array<{ url: string; alt: string }> = [];
  // 兼容 `![alt](url "title")`：URL 之后可能跟可选的 title，
  // 少了这一段会让带 title 的图片提取不到、继续被正文气泡的边框框住。
  const cleaned = text
    .replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      (_match, alt: string, url: string) => {
        if (url) images.push({ url, alt: alt || "" });
        return "";
      },
    )
    .trim();

  return { text: cleaned, images };
}

const MARKDOWN_COMPONENTS: Components = {  p: ({ children }) => (
    <p className="mb-2 whitespace-pre-wrap last:mb-0">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="mb-2 ml-4 list-disc space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-2 ml-4 list-decimal space-y-1">{children}</ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  h1: ({ children }) => (
    <h1 className="mb-2 text-xl font-medium">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2 text-lg font-medium">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-1 text-base font-medium">{children}</h3>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  code: ({ children, className }) => (
    <code className={className}>{children}</code>
  ),
  pre: ({ children }) => <pre>{children}</pre>,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-(--dlg-border) pl-3 italic opacity-80">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="mb-3 overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-[14px]">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-(--dlg-border) bg-(--dlg-surface) px-2 py-1 text-left font-medium">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-(--dlg-border) px-2 py-1">{children}</td>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-(--dlg-accent-text) underline underline-offset-2"
    >
      {children}
    </a>
  ),
};

/**
 * 流式期间与结束后共用同一套 Markdown 渲染。
 * 仅对解析频率做节流，避免长回复每个 chunk 都重排导致卡顿。
 */
function StreamingMarkdown({
  text,
  streaming,
  components,
}: {
  text: string;
  streaming?: boolean;
  components: Components;
}) {
  const rendered = useStreamingText(text, Boolean(streaming));
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={SAFE_REHYPE_PLUGINS}
      components={components}
    >
      {normalizeMarkdownSource(rendered)}
    </ReactMarkdown>
  );
}

interface MessageProps {
  item: DialogueMessage;
  isLatest: boolean;
  agentId?: number;
  streamMode?: boolean;
  characterOverride?: DialogueCharacter;
  onOpenLink?: (url: string) => void;
  onSelectChoice?: (text: string) => void;
  /** 编辑一条已发送的用户消息，保存后从该消息重新生成 */
  onEditMessage?: (messageId: number, text: string) => void;
  /** 生成中禁止编辑，避免与当前流式回复并发 */
  editDisabled?: boolean;
}

function MemoryBadge({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span
      title={`本轮使用了 ${count} 条长期记忆`}
      className="inline-flex items-center gap-1 rounded-full border border-(--dlg-border) bg-(--dlg-surface)/70 px-2 py-0.5 text-[10px] text-(--dlg-text-muted)"
    >
      <Brain className="size-3" />
      长期记忆 {count}
    </span>
  );
}

export default function Message({
  item,
  isLatest,
  agentId,
  characterOverride,
  onOpenLink,
  onSelectChoice,
  onEditMessage,
  editDisabled = false,
}: MessageProps) {
  const dialogueCharacters = useDialogueCharactersContext();
  const interactionSnapshot = useInteractionSnapshot();
  const rawMessageText = item.role === "ai" ? item.lines.join("\n") : "";
  const messageText =
    item.role === "ai" ? extractToolHistoryReply(rawMessageText) : "";
  const itemStreaming = item.role === "ai" && Boolean(item.streaming);
  const hasInteraction =
    item.role === "ai" &&
    Boolean(
      item.tools?.some(
        (tool) =>
          isInteractionTool(tool.name) ||
          interactionSnapshot.pending[tool.id] ||
          interactionSnapshot.resolved[tool.id],
      ),
    );
  const fallbackChoice = useMemo(() => {
    if (
      !isLatest ||
      item.role !== "ai" ||
      itemStreaming ||
      hasInteraction ||
      !onSelectChoice
    ) {
      return null;
    }
    return extractFallbackChoices(messageText);
  }, [
    hasInteraction,
    isLatest,
    item.role,
    itemStreaming,
    messageText,
    onSelectChoice,
  ]);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // 思考过程默认折叠：需要时用户点开「思考过程」即可，避免回复被推理文本撑长
  const [reasoningExpanded, setReasoningExpanded] = useState(false);
  const [narrationExpanded, setNarrationExpanded] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  /** 点开的大图（Markdown 正文里的图片） */
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (editDisabled) setEditing(false);
  }, [editDisabled]);
  const markdownComponents = useMemo<Components>(
    () => ({
      ...MARKDOWN_COMPONENTS,
      a: ({ children, href }) => {
        const url = typeof href === "string" ? href.trim() : "";
        return (
          <a
            href={url || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="text-(--dlg-accent-text) underline underline-offset-2"
            onClick={(event) => {
              if (!url || !onOpenLink) return;
              event.preventDefault();
              onOpenLink(url);
            }}
          >
            {children}
          </a>
        );
      },
      // Markdown 里的图片（模型生成的链接、用户贴的地址）也可以点开看大图
      img: ({ src, alt }) => {
        const url = typeof src === "string" ? attachUrl(src) : "";
        if (!url) return null;
        return (
          <button
            type="button"
            onClick={() => setPreviewImage(url)}
            aria-label="放大预览图片"
            title="点击放大预览"
            className="my-2 block max-w-full cursor-zoom-in overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-surface-strong) p-0 outline-none transition focus-visible:ring-2 focus-visible:ring-(--color-accent)/35"
          >
            <img
              src={url}
              alt={alt ?? "图片"}
              loading="lazy"
              className="max-h-[420px] w-auto max-w-full object-contain"
            />
          </button>
        );
      },
    }),
    [onOpenLink],
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  if (item.role === "narration") {
    const canCollapse = item.text.length > 220;
    // 旁白同样支持 Markdown（加粗 / 斜体 / 引用），样式在原有旁白基础上收敛为紧凑版
    const narrationComponents = {
      p: ({ children }: { children?: ReactNode }) => (
        <p className="mb-1 last:mb-0">{children}</p>
      ),
      ul: ({ children }: { children?: ReactNode }) => (
        <ul className="mb-1 list-disc space-y-0.5 text-left">{children}</ul>
      ),
      ol: ({ children }: { children?: ReactNode }) => (
        <ol className="mb-1 list-decimal space-y-0.5 text-left">{children}</ol>
      ),
      blockquote: ({ children }: { children?: ReactNode }) => (
        <blockquote className="mb-1 border-l-2 border-(--dlg-border) pl-2 opacity-80">
          {children}
        </blockquote>
      ),
      code: ({ children }: { children?: ReactNode }) => (
        <code className="rounded bg-black/5 px-1 py-0.5 text-[12px]">{children}</code>
      ),
    } as Components;
    return (
      <div className="flex justify-center animate-fade-up">
        <div className="w-fit max-w-[80%]">
          <div
            className={`rounded-xl px-5 py-2 text-center text-[13px] italic leading-loose tracking-wide text-(--dlg-text-muted) ${canCollapse && !narrationExpanded
              ? "max-h-32 overflow-hidden"
              : ""
              }`}
          >
            <StreamingMarkdown
              text={item.text}
              streaming={item.streaming}
              components={narrationComponents}
            />
          </div>
          {item.memoryUsed ? (
            <div className="mt-1 flex justify-center">
              <MemoryBadge count={item.memoryUsed} />
            </div>
          ) : null}
          {canCollapse && (
            <button
              type="button"
              className="mx-auto mt-1 flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text)"
              onClick={() => setNarrationExpanded((value) => !value)}
            >
              {narrationExpanded ? (
                <>
                  <ChevronUp className="size-3" />
                  收起旁白
                </>
              ) : (
                <>
                  <ChevronDown className="size-3" />
                  展开旁白
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (item.role === "user" && item.visitFrom) {
    // 另一位角色来串门：这不是用户本人说的话，
    // 用带留言者名字/头像的独立卡片展示，避免被误认成用户的发言。
    const visit = item.visitFrom;
    return (
      <div className="flex items-start gap-3 animate-fade-up">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-(--dlg-border) bg-(--dlg-surface-strong) text-[11px] font-medium text-(--dlg-text-muted)">
          {visit.avatarUrl ? (
            <img
              src={visit.avatarUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            visit.label.slice(0, 1)
          )}
        </span>
        <div className="min-w-0 max-w-[80%]">
          <div className="mb-1 flex items-center gap-2 text-[11px] text-(--dlg-text-muted)">
            <span className="font-medium text-(--dlg-text)">
              {visit.label}
            </span>
            <span className="rounded-full border border-(--dlg-border) px-1.5 py-0.5 text-[9px] tracking-wide">
              来串门
            </span>
          </div>
          <div className="markdown-body w-fit max-w-full rounded-2xl rounded-tl-md border border-dashed border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) px-4 py-2.5 text-[15px] font-light leading-[1.85] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)]">
            <StreamingMarkdown
              text={item.text}
              streaming={false}
              components={markdownComponents}
            />
          </div>
        </div>
      </div>
    );
  }
  if (item.role === "user") {
    const copy = async () => {
      const ok = await copyText(item.text);
      setCopied(ok);
      setCopyFailed(!ok);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        setCopyFailed(false);
      }, 1600);
    };
    const canEdit = item.id > 0 && Boolean(onEditMessage) && !editDisabled;
    const startEditing = () => {
      setDraft(item.text);
      setEditing(true);
    };
    const cancelEditing = () => {
      setEditing(false);
      setDraft(item.text);
    };
    const saveEditing = () => {
      const value = draft.trim();
      if (!value || value === item.text.trim() || !onEditMessage) return;
      onEditMessage(item.id, value);
      setEditing(false);
    };

    return (
      <div className="group flex justify-end animate-fade-up">
        <div className="relative max-w-[80%] text-left">
          {item.attachments && item.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {item.attachments.map((attachment, index) =>
                attachment.isImage && attachment.url ? (
                  <img
                    key={`${attachment.name}-${index}`}
                    src={attachUrl(attachment.url)}
                    alt={attachment.name}
                    className="size-24 rounded-xl object-cover"
                  />
                ) : (
                  <span
                    key={`${attachment.name}-${index}`}
                    className="inline-flex max-w-[200px] items-center gap-1 rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-2 py-1 text-[11px] text-(--dlg-text-muted)"
                  >
                    <FileText
                      className="size-3 shrink-0 text-emerald-600"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="truncate">{attachment.name}</span>
                  </span>
                ),
              )}
            </div>
          )}
          {editing ? (
            <div className="rounded-2xl rounded-br-md border border-(--dlg-bubble-user-border) bg-(--dlg-bubble-user-bg) px-3 py-2 shadow-[var(--dlg-bubble-user-shadow)]">
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    saveEditing();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancelEditing();
                  }
                }}
                rows={Math.min(6, Math.max(2, draft.split("\n").length))}
                placeholder="编辑消息…"
                className="block w-full resize-none bg-transparent text-[15px] font-light leading-[1.85] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint)"
              />
              <div className="mt-1 flex items-center justify-between gap-3">
                <span className="text-[10.5px] leading-tight text-(--dlg-text-faint)">
                  保存后会删除其后的回复并重新生成
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={saveEditing}
                    disabled={!draft.trim() || draft.trim() === item.text.trim()}
                    className="cursor-pointer rounded-md bg-(--color-accent) px-2.5 py-1 text-[11px] font-medium text-(--dlg-send-fg) transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    保存并重新生成
                  </button>
                </div>
              </div>
            </div>
          ) : (
            item.text && (
              <div className="rounded-2xl rounded-br-md border border-(--dlg-bubble-user-border) bg-(--dlg-bubble-user-bg) px-4 py-2.5 text-[15px] font-light leading-[1.85] text-(--dlg-text) shadow-[var(--dlg-bubble-user-shadow)]">
                <p className="whitespace-pre-wrap">
                  {splitActionSegments(item.text).map((segment, index) =>
                    segment.type === "action" ? (
                      <span key={index} className="rp-action">{segment.content}</span>
                    ) : (
                      <span key={index}>{segment.content}</span>
                    ),
                  )}
                </p>
              </div>
            )
          )}
          {!editing && (
            // 操作按钮放在气泡下方（右侧对齐），不再压在左侧外边距上
            <div className="absolute right-0 top-full z-10 mt-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <DialogueIconButton
                icon={copied ? Check : Copy}
                label={
                  copyFailed ? "复制失败" : copied ? "已复制" : "复制消息"
                }
                active={copied}
                onClick={() => void copy()}
                size="sm"
                className="border border-(--dlg-border) bg-(--dlg-surface)"
              />
              {canEdit && (
                <DialogueIconButton
                  icon={Pencil}
                  label="编辑消息"
                  onClick={startEditing}
                  size="sm"
                  className="border border-(--dlg-border) bg-(--dlg-surface)"
                />
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const loadedCharacter =
    dialogueCharacters.byId[item.charId] ??
    (item.speakerName
      ? dialogueCharacters.byName[item.speakerName]
      : undefined);
  const character = characterOverride ??
    loadedCharacter ??
    characters[item.charId] ?? {
    id: item.charId,
    name: item.speakerName || "角色",
    avatar: "角",
    color: "#64748B",
    tagline: "",
    status: "",
    emotion: "",
    avatarUrl: item.speakerAvatarUrl,
  };
  // 去重：后端会在后续消息里重复带上同一轮的工具记录，且每次重试的 tool_call_id
  // 都不同。只按 id 去重会渲染出多张一模一样的卡片，所以按「工具名 + 参数」归并，
  // 保留最后一条（最新状态）。同一条消息里出现两次相同调用，本来就是同一次调用。
  const toolList = (() => {
    const byKey = new Map<string, ToolRecord>();
    for (const tool of item.tools ?? []) {
      byKey.set(`${tool.name}\u0000${tool.args}`, tool);
    }
    return Array.from(byKey.values());
  })();
  const chipTools = toolList.filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !interactionSnapshot.pending[tool.id] &&
      !interactionSnapshot.resolved[tool.id],
  );
  const avatarNode =
    character.avatarUrl && !avatarFailed ? (
      <img
        src={attachUrl(character.avatarUrl)}
        alt={character.name}
        onError={() => setAvatarFailed(true)}
        className="size-8 shrink-0 rounded-full border border-(--dlg-border) object-cover"
      />
    ) : (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full border border-(--dlg-border) text-[13px] font-medium text-white"
        style={{ background: character.color }}
        aria-hidden="true"
      >
        {(character.avatar || character.name).slice(0, 1)}
      </span>
    );
  const isToolHistoryEcho =
    item.role === "ai" && messageText !== rawMessageText;
  // 正在等用户登录/扫码：无论如何都要在聊天里出一个气泡，
  // 不能只靠工具卡片——用户根本不知道要自己去操作。
  const waitingForUser = toolList.find(
    (tool) => tool.name === "browser_wait_for" && tool.status === "running",
  );
  const visibleLines = isToolHistoryEcho
    ? messageText
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
    : item.lines.length > 0
      ? item.lines
      : item.streaming
        ? [""]
        : [];
  /**
   * imageUrl 与 lines/tools 在数据层并不互斥（后端可能既回图又回说明）。
   * 因此图片块不能独占整条消息：只有本条没有正文也没有工具时，
   * 图片块才自带头像和名字，否则会和文字气泡各渲染一份标题。
   */
  const imageOwnsHeader = visibleLines.length === 0 && chipTools.length === 0;

  return (
    <>
      <div className="animate-fade-up">
      <div className="space-y-2">
        {visibleLines.map((line, index) => {
          const isFirstBubble = index === 0;
          // 工具日志与正文分开渲染：判据见 utils/split-tool-process
          const { reply: rawReply, process: processLines } = splitToolProcess(line);
          // 自评标签只给引擎用，不展示（流式时连未闭合的尾巴一起切掉）
          const { clean: replyText } = parseSelfReport(rawReply, {
            streaming: item.streaming,
          });
          // 图片从正文里拆出来：文字气泡只放文字，图片单独一块。
          const { text: reply, images: replyImages } = extractMarkdownImages(replyText);
          const showBubble =
            reply.length > 0 ||
            (item.streaming && index === visibleLines.length - 1 && replyImages.length === 0);
          return (
            <div
              key={`${item.id}-${index}`}
              className="flex items-start gap-3"
            >
              {isFirstBubble ? (
                avatarNode
              ) : (
                <span className="size-8 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                {isFirstBubble && (
                  <div className="flex min-h-8 items-center gap-3">
                    <span
                      className="text-[11px] font-medium tracking-[0.12em]"
                      style={{ color: character.color }}
                    >
                      {character.name}
                    </span>
                    <MemoryBadge count={item.memoryUsed} />
                    {typeof item.pointsConsumed === "number" &&
                      item.pointsConsumed > 0 && (
                        <span
                          title={
                            typeof item.remainingPoints === "number"
                              ? `扣费后剩余 ${item.remainingPoints} 积分`
                              : undefined
                          }
                          className="inline-flex items-center gap-0.5 rounded-full border border-(--dlg-border) px-1.5 py-0.5 text-[10px] leading-none text-(--dlg-text-muted)"
                        >
                          <Coins className="size-2.5" strokeWidth={1.8} />
                          消耗 {item.pointsConsumed} 积分
                        </span>
                      )}
                  </div>
                )}
                {isFirstBubble && item.reasoning && (
                  <ReasoningBlock
                    messageId={String(item.id)}
                    reasoning={item.reasoning}
                    expanded={reasoningExpanded}
                    onToggle={() => setReasoningExpanded((value) => !value)}
                  />
                )}
                {processLines.length > 0 && (
                  <ToolProcessBlock lines={processLines} />
                )}
                {/* 工具执行记录放在气泡上方：先看做了什么，再看说了什么 */}
                {isFirstBubble && chipTools.length > 0 && (
                  <ToolChips tools={chipTools} />
                )}
                {showBubble && (
                  <div
                    className={`markdown-body w-fit max-w-[85%] rounded-2xl border border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) px-4 py-2.5 text-[15px] font-light leading-[1.85] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)] ${
                      isFirstBubble ? "rounded-tl-md" : ""
                    }`}
                  >
                    {reply && (
                      <StreamingMarkdown
                        text={markActionSpans(reply)}
                        streaming={item.streaming}
                        components={markdownComponents}
                      />
                    )}
                    {!reply && item.streaming && (
                      <span className="inline-block h-4 w-0.5 animate-pulse bg-current" />
                    )}
                  </div>
                )}
                {replyImages.map((image, imageIndex) => (
                  <ImageMessage
                    key={`${item.id}-${index}-img-${imageIndex}`}
                    imageUrl={image.url}
                    plain
                  />
                ))}
              </div>
            </div>
          );
        })}
        {/* 等待用户操作时给一条明确的对话气泡，避免只剩一个转圈的工具卡片 */}
        {waitingForUser && (
          <div className="flex items-start gap-3">
            {avatarNode}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex min-h-8 items-center gap-3">
                <span
                  className="text-[11px] font-medium tracking-[0.12em]"
                  style={{ color: character.color }}
                >
                  {character.name}
                </span>
              </div>
              <div className="w-fit max-w-[85%] rounded-2xl rounded-tl-md border border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) px-4 py-2.5 text-[15px] font-light leading-[1.85] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)]">
                <p>需要你在浏览器里登录一下，我就在这儿等着。</p>
                <p className="mt-1 text-[12px] font-normal text-(--dlg-text-muted)">
                  登录好了我会自己继续，你不用特意叫我。
                </p>
              </div>
            </div>
          </div>
        )}
        {/* 纯工具轮（没有正文）也要显示工具执行记录，否则实时流里看不到，
            刷新后历史消息合并了正文才出现。 */}
        {visibleLines.length === 0 && chipTools.length > 0 && (
          <div className="flex items-start gap-3">
            {avatarNode}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex min-h-8 items-center gap-3">
                <span
                  className="text-[11px] font-medium tracking-[0.12em]"
                  style={{ color: character.color }}
                >
                  {character.name}
                </span>
                <MemoryBadge count={item.memoryUsed} />
              </div>
              {/* 只有工具、没有正文的轮次同样可能带推理内容：
                  此前 reasoning 只挂在文字气泡里，这类消息的思考过程会整段消失。 */}
              {item.reasoning && (
                <ReasoningBlock
                  messageId={`${item.id}-tool`}
                  reasoning={item.reasoning}
                  expanded={reasoningExpanded}
                  onToggle={() => setReasoningExpanded((value) => !value)}
                />
              )}
              <ToolChips tools={chipTools} />
            </div>
          </div>
        )}
        {item.imageUrl && (
          <div className="flex items-start gap-3">
            {imageOwnsHeader ? (
              avatarNode
            ) : (
              // 正文/工具已经占用了头像与标题，这里只对齐缩进，避免重复标题
              <span className="size-8 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              {imageOwnsHeader && (
                <div className="flex min-h-8 items-center gap-3">
                  <span
                    className="text-[11px] uppercase tracking-[0.3em]"
                    style={{ color: character.color }}
                  >
                    {character.name}
                  </span>
                  <MemoryBadge count={item.memoryUsed} />
                </div>
              )}
              <ImageMessage imageUrl={item.imageUrl} plain />
            </div>
          </div>
        )}
        {/* 只渲染「工具条没覆盖的那些」。此前用全量 toolList，审批类工具
            （terminal_exec 等，不在 INTERACTION_TOOL_NAMES 里）会同时出现在
            工具条和结果卡中；刷新后交互快照清空，同一次调用就被渲染两遍。 */}
        {toolList
          .filter((tool) => !chipTools.includes(tool))
          .map((tool) => (
            <div key={tool.id || `${tool.name}:${tool.args}`} className="ml-11">
              <InteractionCard tool={tool} />
            </div>
          ))}
        {fallbackChoice && onSelectChoice && (
          <FallbackChoiceCard
            choice={fallbackChoice}
            onSelect={onSelectChoice}
          />
        )}
      </div>
      </div>

      {previewImage && (
        <ImagePreviewDialog
          src={previewImage}
          alt="图片预览"
          onClose={() => setPreviewImage(null)}
        />
      )}
    </>
  );
}

