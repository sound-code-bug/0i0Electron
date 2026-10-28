import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Music2,
  Volume2,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  characters,
  type DialogueCharacter,
  type DialogueMessage,
} from "../data";
import DialogueIconButton from "./DialogueIconButton";
import ImageMessage from "./ImageMessage";
import { ToolChips } from "./MessageBubble";
import InteractionCard from "./InteractionCard";
import FallbackChoiceCard from "./FallbackChoiceCard";
import ReasoningBlock from "./ReasoningBlock";
import { normalizeMarkdownSource, SAFE_REHYPE_PLUGINS } from "@/utils/markdown";
import { attachUrl } from "@/utils/attach";
import { useStreamingText } from "@/hooks/use-streaming-text";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import {
  isInteractionTool,
  useInteractionSnapshot,
} from "@/services/interaction-tools";
import { extractFallbackChoices } from "../utils/fallback-choice";
import { playLocalVoice } from "@/services/local-voice";
import { message as toast } from "@/components/ui/message";
import { useLocalVoiceConfig } from "@/hooks/use-local-voice";
import VoiceResponseBubble from "./VoiceResponseBubble";
import "../style/index.scss";

const MARKDOWN_COMPONENTS: Components = {
  p: ({ children }) => (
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
}: MessageProps) {
  const dialogueCharacters = useDialogueCharactersContext();
  const effectiveAgentId = item.role === "ai" ? item.agentId ?? agentId : agentId;
  const localVoiceConfig = useLocalVoiceConfig(effectiveAgentId);
  const interactionSnapshot = useInteractionSnapshot();
  const messageText = item.role === "ai" ? item.lines.join("\n") : "";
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
  // 思考过程默认折叠：需要时用户点开「思考过程」即可，避免回复被推理文本撑长
  const [reasoningExpanded, setReasoningExpanded] = useState(false);
  const [narrationExpanded, setNarrationExpanded] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState<"speech" | "singing" | "">("");
  const copiedTimerRef = useRef<number | null>(null);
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
            className={`rounded-xl bg-(--dlg-surface)/60 px-5 py-3 text-center text-[13px] italic leading-loose tracking-wide text-(--dlg-text-muted) ring-1 ring-(--dlg-border) ${canCollapse && !narrationExpanded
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

  if (item.role === "user") {
    const copy = async () => {
      await navigator.clipboard?.writeText(item.text);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1400);
    };

    return (
      <div className="group flex justify-end animate-fade-up">
        <div className="relative max-w-[95%] text-right">
          <div className="mb-2 text-[10px] uppercase tracking-[0.25em] text-(--dlg-text-faint)">
            你
          </div>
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
          {item.text && (
            <p className="text-[16px] font-light leading-relaxed text-(--dlg-text)">
              {item.text}
            </p>
          )}
          <DialogueIconButton
            icon={Copy}
            label={copied ? "已复制" : "复制消息"}
            active={copied}
            onClick={() => void copy()}
            size="sm"
            className="absolute -left-10 top-1/2 -translate-y-1/2 border border-(--dlg-border) bg-(--dlg-surface) opacity-0 backdrop-blur-md group-hover:opacity-100 group-focus-within:opacity-100"
          />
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
  const toolList = item.tools ?? [];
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
  const visibleLines = item.lines.length > 0
    ? item.lines
    : item.streaming
      ? [""]
      : [];
  const playVoice = async (mode: "speech" | "singing") => {
    if (!messageText.trim() || voiceBusy) return;
    setVoiceBusy(mode);
    try {
      await playLocalVoice(messageText, mode, undefined, effectiveAgentId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "本地语音播放失败");
    } finally {
      setVoiceBusy("");
    }
  };
  const voiceReplyActive =
    item.role === "ai" &&
    !item.streaming &&
    Boolean(item.voiceMode) &&
    localVoiceConfig.enabled &&
    localVoiceConfig.voiceBubble &&
    Boolean(
      item.voiceMode === "singing"
        ? localVoiceConfig.singing.endpoint.trim()
        : localVoiceConfig.speech.endpoint.trim(),
    );

  return (
    <div className="animate-fade-up">
      <div className="space-y-4">
        {!item.imageUrl && voiceReplyActive && (
          <div className="flex items-start gap-3">
            {avatarNode}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex min-h-8 items-center gap-3">
                <span
                  className="text-[11px] uppercase tracking-[0.3em]"
                  style={{ color: character.color }}
                >
                  {character.name}
                </span>
                <MemoryBadge count={item.memoryUsed} />
              </div>
              {item.reasoning && (
                <ReasoningBlock
                  messageId={String(item.id)}
                  reasoning={item.reasoning}
                  expanded={reasoningExpanded}
                  onToggle={() => setReasoningExpanded((value) => !value)}
                />
              )}
              <VoiceResponseBubble
                text={messageText}
                mode={item.voiceMode}
                agentId={effectiveAgentId}
                transcript={
                  <div className="flex flex-col gap-1.5">
                    {visibleLines.map((line, index) => (
                      <div key={`${item.id}-transcript-${index}`}>
                        <StreamingMarkdown
                          text={line}
                          components={markdownComponents}
                        />
                      </div>
                    ))}
                  </div>
                }
              />
              {chipTools.length > 0 && <ToolChips tools={chipTools} />}
            </div>
          </div>
        )}
        {!item.imageUrl && !voiceReplyActive && visibleLines.map((line, index) => {
          const isFirstBubble = index === 0;
          return (
            <div
              key={`${item.id}-${index}`}
              className="flex items-start gap-3"
            >
              {avatarNode}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex min-h-8 items-center gap-3">
                  <span
                    className="text-[11px] uppercase tracking-[0.3em]"
                    style={{ color: character.color }}
                  >
                    {character.name}
                  </span>
                  {isFirstBubble && <MemoryBadge count={item.memoryUsed} />}
                </div>
                {isFirstBubble && item.reasoning && (
                  <ReasoningBlock
                    messageId={String(item.id)}
                    reasoning={item.reasoning}
                    expanded={reasoningExpanded}
                    onToggle={() => setReasoningExpanded((value) => !value)}
                  />
                )}
                <div
                  className="markdown-body w-fit max-w-[85%] rounded-2xl rounded-tl-sm border border-(--dlg-border) bg-(--dlg-surface-strong) px-4 py-3 text-sm font-light leading-[1.9] text-(--dlg-text)"
                >
                  <StreamingMarkdown
                    text={line}
                    streaming={item.streaming}
                    components={markdownComponents}
                  />
                  {!line && item.streaming && (
                    <span className="inline-block h-4 w-0.5 animate-pulse bg-current" />
                  )}
                </div>
                {isFirstBubble && chipTools.length > 0 && (
                  <ToolChips tools={chipTools} />
                )}
                {isFirstBubble && !item.streaming && messageText.trim() && (
                  <div className="flex items-center gap-1">
                    <DialogueIconButton
                      icon={Volume2}
                      label="朗读这条回复"
                      active={voiceBusy === "speech"}
                      disabled={Boolean(voiceBusy)}
                      onClick={() => void playVoice("speech")}
                      size="sm"
                    />
                    <DialogueIconButton
                      icon={Music2}
                      label="把这条回复交给本地歌声服务演唱"
                      active={voiceBusy === "singing"}
                      disabled={Boolean(voiceBusy)}
                      onClick={() => void playVoice("singing")}
                      size="sm"
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {item.imageUrl && (
          <div className="flex items-start gap-3">
            {avatarNode}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex min-h-8 items-center gap-3">
                <span
                  className="text-[11px] uppercase tracking-[0.3em]"
                  style={{ color: character.color }}
                >
                  {character.name}
                </span>
                <MemoryBadge count={item.memoryUsed} />
              </div>
              <ImageMessage imageUrl={item.imageUrl} />
            </div>
          </div>
        )}
        {!item.imageUrl &&
          toolList.map((tool) => (
            <div key={tool.id} className="ml-11">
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
  );
}
