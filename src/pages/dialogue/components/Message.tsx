import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Pencil,
  Phone,
  RotateCw,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { VoiceReply, emotionEmoji } from "./VoiceReply";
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
import VideoMessage from "./VideoMessage";
import ImageGenerationPlaceholder from "./ImageGenerationPlaceholder";
import VideoGenerationPlaceholder from "./VideoGenerationPlaceholder";
import { IMAGE_TOOL_NAMES } from "@/services/image-tools";
import { VIDEO_TOOL_NAMES } from "@/services/video-tools";
import { useImageAspectRatio } from "@/hooks/use-media-frame";
import ImagePreviewDialog from "@/components/composer/ImagePreviewDialog";
import InteractionCard from "./InteractionCard";
import FallbackChoiceCard from "./FallbackChoiceCard";
import WebSearchSources from "./WebSearchSources";
import ReasoningBlock from "./ReasoningBlock";
import { ToolChips } from "./MessageBubble";
import MessageCostMeta from "./MessageCostMeta";
import type { InteractionResult } from "@/services/interaction-tools";
import { splitToolProcess } from "../utils/split-tool-process";
import { dialogueMessageKey } from "../utils/dialogue-data";
import { markActionSpans, splitActionSegments } from "../utils/action-syntax";
import { isSilentDesktopVisionTool } from "@/services/desktop-vision";
import { parseSelfReport } from "@/services/persona/self-report";
import {
  normalizeMarkdownSource,
  normalizeStandaloneImageMarkdown,
  SAFE_REHYPE_PLUGINS,
  stabilizeStreamingMarkdown,
} from "@/utils/markdown";
import { attachIdentity, attachUrl } from "@/utils/attach";
import { useChatImageUrl } from "@/services/chat-images";
import { copyText } from "@/utils/clipboard";
import { formatTimeSeconds } from "../utils/format";
import { extractToolHistoryReply } from "../utils/tool-history";
import { useStreamingText } from "@/hooks/use-streaming-text";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import {
  isInteractionTool,
  useInteractionSnapshot,
} from "@/services/interaction-tools";
import { extractFallbackChoices } from "../utils/fallback-choice";
import "../style/index.scss";

/** 用户消息默认折叠时保留的高度，约四行半正文；超出部分点击展开 */
const USER_TEXT_COLLAPSED_HEIGHT = 120;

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


/** 语音条渲染数据：从工具记录还原（工具结果随消息落库，刷新后仍在）。 */
interface VoiceBarData {
  key: string;
  kind: "voice" | "preview";
  text: string;
  durationSeconds?: number;
  expression?: string;
  /** 模型决定的情绪与强度：语音条小标记 + 重播透传 */
  emotion?: string;
  intensity?: number;
  /** voice_bar 缓存字段：有 audioUrl 重播直接播缓存，不按当前音色重新合成 */
  audioUrl?: string;
  audioPath?: string;
  voiceProfileVersion?: string;
  cacheKey?: string;
  cacheHit?: boolean;
}

function parseToolJson(raw?: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
}

/*
 * speak_text / adjust_voice 只自动播放一次是不够的：播放完界面上什么都不留，
 * 用户没法重听。此前 VoiceReply 只挂在 item.voiceReply 标记上，而该标记
 * 从未被置 true，语音条因此从不渲染。这里改从工具记录派生：
 * 新结果带 voice_bar（文本/时长/表情/情绪/强度 + audio_url/audio_path/
 * voice_profile_version/cache_key/cache_hit 缓存字段），旧历史按工具参数兜底
 * （speak_text 的 text、adjust_voice 的 preview_text 或默认试听句），
 * 工具记录本身随消息持久化，刷新/重进会话语音条仍在、可点击重播。
 */
function voiceBarsFromTools(tools: ToolRecord[]): VoiceBarData[] {
  const bars: VoiceBarData[] = [];
  for (const tool of tools) {
    if (tool.name !== "speak_text" && tool.name !== "adjust_voice") continue;
    if (tool.status !== "done") continue;
    const result = parseToolJson(tool.result);
    if (result.ok === false) continue;
    const args = parseToolJson(tool.args);
    const bar = (result.voice_bar ?? {}) as Record<string, unknown>;
    const preview = tool.name === "adjust_voice" || bar.kind === "preview";
    const text = String(
      bar.text ??
        (preview
          ? String(args.preview_text ?? "").trim() ||
            "你好呀，这是我调整之后的声音，你听听喜不喜欢。"
          : args.text ?? ""),
    ).trim();
    if (!text) continue;
    const duration = Number(bar.duration_seconds ?? 0);
    const rawIntensity = Number(bar.intensity ?? args.intensity);
    bars.push({
      key: tool.id || `${tool.name}-${bars.length}`,
      kind: preview ? "preview" : "voice",
      text,
      durationSeconds: duration > 0 ? Math.ceil(duration) : undefined,
      expression:
        String(bar.expression ?? args.expression ?? "").trim() || undefined,
      emotion:
        String(bar.emotion ?? args.emotion ?? result.emotion ?? "").trim() ||
        undefined,
      intensity: Number.isFinite(rawIntensity)
        ? Math.min(1, Math.max(0, rawIntensity))
        : undefined,
      audioUrl:
        String(bar.audio_url ?? result.audio_url ?? "").trim() || undefined,
      audioPath:
        String(bar.audio_path ?? result.audio_path ?? "").trim() || undefined,
      voiceProfileVersion:
        String(
          bar.voice_profile_version ?? result.voice_profile_version ?? "",
        ).trim() || undefined,
      cacheKey:
        String(bar.cache_key ?? result.cache_key ?? "").trim() || undefined,
      cacheHit:
        typeof bar.cache_hit === "boolean"
          ? bar.cache_hit
          : typeof result.cache_hit === "boolean"
            ? result.cache_hit
            : undefined,
    });
  }
  /*
   * 去重：一次调音色里 adjust_voice 试听 + 随后的 speak_text 是同一件事，
   * 只显示一条语音条，由 speak_text 承载；纯调音色（无 speak_text）时
   * 保留试听那条保证可重播。相同文本的重复记录也只留一条。
   */
  const hasVoice = bars.some((bar) => bar.kind === "voice");
  const seen = new Set<string>();
  return bars.filter((bar) => {
    if (hasVoice && bar.kind === "preview") return false;
    // 同文本但不同音色版本/音频是两条不同的语音，不能按文本去重掉。
    const dedupKey = [
      bar.text,
      bar.cacheKey ?? "",
      bar.audioUrl ?? "",
      bar.voiceProfileVersion ?? "",
      bar.emotion ?? "",
    ].join("::");
    if (seen.has(dedupKey)) return false;
    seen.add(dedupKey);
    return true;
  });
}

/**
 * 表情由模型决定：finish_turn / 语音工具的 expression 参数，或消息字段。
 * 缺 expression 时用同轮 emotion 兜底显示（仅显示层 emoji 映射，
 * 情绪本身仍是模型给的，前端不判断情绪），保证表情与 emotion 一致。
 */
function expressionFromTools(tools: ToolRecord[]): string {
  let emotionFallback = "";
  for (let i = tools.length - 1; i >= 0; i -= 1) {
    const tool = tools[i];
    if (!["finish_turn", "speak_text", "adjust_voice"].includes(tool.name)) continue;
    const args = parseToolJson(tool.args);
    const result = parseToolJson(tool.result);
    const bar = (result.voice_bar ?? {}) as Record<string, unknown>;
    const value = String(
      args.expression ?? bar.expression ?? result.expression ?? "",
    ).trim();
    if (value) return value.slice(0, 16);
    if (!emotionFallback) {
      const emotion = String(
        args.emotion ?? bar.emotion ?? result.emotion ?? "",
      ).trim();
      emotionFallback = emotionEmoji(emotion) || emotion.slice(0, 16);
    }
  }
  return emotionFallback;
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
 *
 * 必须包 memo：时间线里每条历史消息都会随父级重渲染而重跑，
 * 文本没变时 ReactMarkdown 仍会重新解析一遍，长对话里就会明显掉帧。
 */
const StreamingMarkdown = memo(function StreamingMarkdown({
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
});

interface MessageProps {
  item: DialogueMessage;
  isLatest: boolean;
  hasLaterMessage?: boolean;
  agentId?: number;
  streamMode?: boolean;
  characterOverride?: DialogueCharacter;
  storyMode?: boolean;
  knownSpeakerNames?: ReadonlySet<string>;
  onOpenLink?: (url: string) => void;
  onSelectChoice?: (text: string) => void;
  /** 历史交互记录仍可恢复时，回传原工具调用结果。 */
  onResolveInteraction?: (
    tool: ToolRecord,
    result: InteractionResult,
  ) => void;
  /** 历史里被刷新打断、但服务端仍在等结果的工具调用：继续执行 */
  onResumeTools?: (tools: ToolRecord[]) => void;
  /** 编辑一条已发送的用户消息，保存后从该消息重新生成 */
  onEditMessage?: (messageId: number, text: string) => void;
  /** 生成中禁止编辑，避免与当前流式回复并发 */
  editDisabled?: boolean;
  /** 挂在消息头部的实时状态，如「让我想想…」 */
  liveStatus?: ReactNode;
  /**
   * 本回合仍在进行（含工具执行期间）。
   *
   * 工具轮里这条消息自身不在流式输出，但用户还在等。底部秒表据此继续走，
   * 否则每次调工具都会定格在一个数字上，看起来像卡住了。
   */
  turnActive?: boolean;
  /** 是否渲染底部的耗时/积分行；一个回合只在最后一条上显示 */
  showCostMeta?: boolean;
  /**
   * 本回合的过程正由时间线末尾的状态区（思考中 / 执行中）统一承载。
   *
   * 等待期间那条状态区已经把「现在在做什么」和走过的步骤列清楚了，
   * 消息里再摆一遍执行记录就是同一件事说两遍，这里让位；回合收尾后
   * 状态区收起，执行记录照常回到消息里供复盘。
   */
  statusAreaActive?: boolean;
  /** 重发一条失败的发言（后端 5 分钟内同句会复用上一轮，不会重复落库） */
  onRetryMessage?: (text: string, messageId: number) => void;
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

/**
 * 用户附图。
 *
 * metadata.images 里可能是私有路径（attach/private-chat/...），要带登录态
 * 才读得到；这里解析成 blob URL 再交给 <img>。取不到时只显示「图片」占位，
 * 不显示破图图标，也不影响后面的文字。
 */
function UserAttachmentImage({
  source,
  name,
  maxWidthClass,
  onOpen,
}: {
  source: string;
  name: string;
  maxWidthClass: string;
  onOpen: (url: string) => void;
}) {
  const url = useChatImageUrl(source);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [url]);
  if (!url || failed) {
    return (
      <span
        className={`flex ${maxWidthClass} aspect-square min-w-0 flex-1 items-center justify-center rounded-xl border border-(--dlg-border) bg-(--dlg-surface) text-[11px] text-(--dlg-text-faint)`}
      >
        图片
      </span>
    );
  }
  return (
    <img
      src={url}
      alt={name}
      title="点击查看大图"
      onClick={() => onOpen(url)}
      onError={() => setFailed(true)}
      className={`min-w-0 flex-1 ${maxWidthClass} aspect-square cursor-zoom-in rounded-xl object-cover`}
    />
  );
}

export default function Message({
  item,
  isLatest,
  hasLaterMessage = false,
  agentId,
  characterOverride,
  storyMode = false,
  knownSpeakerNames,
  onOpenLink,
  onSelectChoice,
  onResolveInteraction,
  onResumeTools,
  onEditMessage,
  editDisabled = false,
  liveStatus,
  turnActive = false,
  showCostMeta = true,
  statusAreaActive = false,
  onRetryMessage,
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
  const [transcriptId, setTranscriptId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  /** 用户消息过长时默认折叠，点「展开」看全文 */
  const [textExpanded, setTextExpanded] = useState(false);
  /** 折叠内容是否真的超过了显示上限；只有超高才给展开按钮 */
  const [textOverflowing, setTextOverflowing] = useState(false);
  /** 用户消息正文的真正高度（不受折叠裁剪影响），用来判断要不要给展开按钮 */
  const userTextRef = useRef<HTMLParagraphElement>(null);
  /*
   * 思考过程：生成期间展开，生成完自动折叠。
   *
   * 开着思考时用户确实想看推理过程，所以一开始（和流式期间）铺开；
   * 但一轮答完之后那一大段推理还占着屏幕，正文被压到很下面，翻起来累。
   * 收尾时折成一行「思考过程」，想看再点开。
   *
   * 只在 streaming 翻转的那一刻改状态，不覆盖用户在稳定态里手动展开/折叠。
   */
  const [reasoningExpanded, setReasoningExpanded] = useState(itemStreaming);
  const prevReasoningStreamingRef = useRef(itemStreaming);
  useEffect(() => {
    if (prevReasoningStreamingRef.current !== itemStreaming) {
      prevReasoningStreamingRef.current = itemStreaming;
      setReasoningExpanded(itemStreaming);
    }
  }, [itemStreaming]);
  const [narrationExpanded, setNarrationExpanded] = useState(false);
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  // 头像地址/消息变化时重试加载，避免附件代理修复前的一次 404 永久锁死首字兜底。
  useEffect(() => {
    setFailedAvatarSrc(null);
  }, [item.id, characterOverride?.avatarUrl, item.role === "ai" ? item.speakerAvatarUrl : undefined]);
  /** 点开的大图（Markdown 正文里的图片） */
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (editDisabled) setEditing(false);
  }, [editDisabled]);
  /*
   * components 必须长期稳定，否则 StreamingMarkdown 的 memo 形同虚设：
   * 上层每帧传一个新 onOpenLink，整套 Markdown 组件就会重建、重新解析。
   * 回调走 ref，依赖数组留空。
   */
  const onOpenLinkRef = useRef(onOpenLink);
  onOpenLinkRef.current = onOpenLink;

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
              if (!url || !onOpenLinkRef.current) return;
              event.preventDefault();
              onOpenLinkRef.current(url);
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
    // 见上：回调已走 ref，这里保持空依赖，避免每帧重建 Markdown 组件表
    [],
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  /*
   * 用户消息过长时折叠：只折叠内容，不折叠附件与编辑态。
   * 测的是正文段落本身的高度 —— 外层折叠容器只是把它裁掉，
   * 段落自己仍按完整内容排版，所以收起状态下也能判断要不要给展开按钮。
   */
  useLayoutEffect(() => {
    const node = userTextRef.current;
    if (!node || editing) {
      setTextOverflowing(false);
      return;
    }
    const measure = () => {
      setTextOverflowing(node.offsetHeight > USER_TEXT_COLLAPSED_HEIGHT + 8);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [editing, item.role === "user" ? item.text : ""]);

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
      <div className="flex justify-center">
        <div className="w-fit max-w-[80%]">
          <div
            className={`rounded-xl px-5 py-2 text-center text-[13px] leading-loose tracking-wide text-(--dlg-text-muted) ${canCollapse && !narrationExpanded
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
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-(--dlg-border) bg-(--dlg-surface-strong) text-[11px] font-medium text-(--dlg-text-muted)">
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
          <div className="markdown-body w-fit max-w-full rounded-2xl rounded-tl-md border border-dashed border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) px-3.5 py-2 text-[14px] font-light leading-[1.7] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)]">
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

    /*
     * 附图尺寸随数量收缩，保证永远排成一行。
     *
     * 原来固定 size-24 + flex-wrap：右侧面板展开后消息区只剩两百来像素，
     * 三张 96px 的图放不下，第三张就被折到第二行，看起来像是拆成了两块。
     * 改成 flex 平分 + 正方形后，图随可用宽度等比缩小，几张都不会换行；
     * 单张或两张时仍有 max-w 上限，不会被拉成一整块大图。
     */
    const attachmentImageCount = (item.attachments ?? []).filter(
      (attachment) => attachment.isImage && attachment.url,
    ).length;
    const attachmentMaxWidth =
      attachmentImageCount <= 2 ? "max-w-32" : "max-w-24";

    return (
      <>
        <div className="group flex justify-end">
        <div className="relative max-w-[80%] text-left">
          {item.attachments && item.attachments.length > 0 && (
            <div className="mb-2 flex justify-end gap-2">
              {item.attachments.map((attachment, index) =>
                attachment.isImage && attachment.url ? (
                  <UserAttachmentImage
                    key={`${attachment.name}-${index}`}
                    source={attachment.url}
                    name={attachment.name}
                    maxWidthClass={attachmentMaxWidth}
                    onOpen={setPreviewImage}
                  />
                ) : (
                  <span
                    key={`${attachment.name}-${index}`}
                    className="inline-flex max-w-[200px] shrink-0 items-center gap-1 rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-2 py-1 text-[11px] text-(--dlg-text-muted)"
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
            <div className="w-full max-w-[620px] rounded-2xl border border-(--dlg-border) bg-(--dlg-bubble-assistant-bg) p-3.5 shadow-[0_14px_38px_-28px_rgba(0,0,0,0.5)]">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-(--dlg-text)">
                  <Pencil className="size-3.5 text-(--color-accent-text)" />
                  编辑消息
                </span>
                <span className="text-[10px] text-(--dlg-text-faint)">
                  Enter 保存 · Shift+Enter 换行
                </span>
              </div>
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
                className="mt-2.5 block min-h-[76px] w-full resize-y rounded-xl border border-(--dlg-border) bg-(--dlg-surface) px-3 py-2.5 text-[13.5px] leading-[1.75] text-(--dlg-text) outline-none transition-colors placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/45 focus:bg-(--dlg-panel)"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0 flex-1 text-[10.5px] leading-4 text-(--dlg-text-muted)">
                  保存后会删除后续回复并重新生成
                </span>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="h-8 cursor-pointer rounded-lg border border-(--dlg-border) px-3 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={saveEditing}
                    disabled={!draft.trim() || draft.trim() === item.text.trim()}
                    className="h-8 cursor-pointer rounded-lg bg-(--color-accent-strong) px-3.5 text-[11px] font-medium text-(--color-accent-fg) transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    保存并重新生成
                  </button>
                </div>
              </div>
            </div>
          ) : (
            // 气泡按正文宽度收缩并贴右：block 元素默认会被上方的附件行撑到
            // 同一宽度，短句就会出现「右边空一大块」的观感。
            item.text && (
              <div
                className="dlg-user-bubble relative ml-auto w-fit max-w-full overflow-hidden rounded-2xl border border-(--dlg-bubble-user-border) bg-(--dlg-bubble-user-bg) px-3.5 py-2 text-[14px] font-light leading-[1.7] text-(--dlg-bubble-user-fg) shadow-[var(--dlg-bubble-user-shadow)]"
                style={
                  textOverflowing && !textExpanded
                    ? { maxHeight: USER_TEXT_COLLAPSED_HEIGHT }
                    : undefined
                }
              >
                <p ref={userTextRef} className="whitespace-pre-wrap">
                  {splitActionSegments(item.text).map((segment, index) =>
                    segment.type === "action" ? (
                      <span key={index} className="rp-action">{segment.content}</span>
                    ) : (
                      <span key={index}>{segment.content}</span>
                    ),
                  )}
                </p>
                {textOverflowing && !textExpanded && (
                  // 只留一层淡淡的下缘渐隐，暗示下面还有内容；不写字，交给下面的展开按钮
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-(--dlg-bubble-user-bg) via-(--dlg-bubble-user-bg)/80 to-transparent" />
                )}
              </div>
            )
          )}
          {!editing && textOverflowing && (
            <button
              type="button"
              onClick={() => setTextExpanded((value) => !value)}
              className="mt-1 flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text)"
            >
              {textExpanded ? (
                <>
                  <ChevronUp className="size-3" />
                  收起
                </>
              ) : (
                <>
                  <ChevronDown className="size-3" />
                  展开全部
                </>
              )}
            </button>
          )}
          {!editing && (
            // 时间、重试入口与操作按钮同处一行，避免「没送达」和时间在气泡下方叠在一起。
            // 失败时这一行走正常文档流：既常显，又能撑开高度，不会压到下一条气泡。
            <div
              className={
                item.failed
                  ? "relative mt-1 flex items-center justify-end gap-2"
                  : "absolute right-0 top-full z-10 mt-1 flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
              }
            >
              {item.failed && (
                <button
                  type="button"
                  onClick={() => onRetryMessage?.(item.text, item.id)}
                  title="重新发送这句"
                  className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[10.5px] text-red-400/90 transition-opacity hover:opacity-75"
                >
                  <RotateCw className="size-3" aria-hidden="true" />
                  没送达，点这里重试
                </button>
              )}
              <span className="shrink-0 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
                {formatTimeSeconds(item.timestamp).slice(0, 5)}
              </span>
              <div className="flex shrink-0 gap-0.5">
                <DialogueIconButton
                  icon={copied ? Check : Copy}
                  label={
                    copyFailed ? "复制失败" : copied ? "已复制" : "复制消息"
                  }
                  active={copied}
                  onClick={() => void copy()}
                  size="sm"
                  className="hover:bg-transparent active:bg-transparent"
                />
                {canEdit && (
                  <DialogueIconButton
                    icon={Pencil}
                    label="编辑消息"
                    onClick={startEditing}
                    size="sm"
                    className="hover:bg-transparent active:bg-transparent"
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* 用户消息里的附图也要能点开看大图（原来只有助手生成的图支持） */}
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

  const loadedCharacter =
    dialogueCharacters.byId[item.charId] ??
    (item.speakerName
      ? dialogueCharacters.byName[item.speakerName]
      : undefined);
  const baseCharacter = characterOverride ??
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
  // 与会话列表同一数据源：任一来源有头像图就用图，speakerAvatarUrl 兜底，
  // 避免 characterOverride 只有首字时把已有头像盖掉。
  const character = {
    ...baseCharacter,
    avatarUrl:
      baseCharacter.avatarUrl ||
      item.speakerAvatarUrl ||
      loadedCharacter?.avatarUrl ||
      undefined,
  };
  const rawSpeakerName = item.speakerName?.trim() ?? "";
  const genericSpeaker =
    !rawSpeakerName ||
    rawSpeakerName === "角色" ||
    rawSpeakerName === "成员";
  const isNpc =
    storyMode &&
    !genericSpeaker &&
    Boolean(knownSpeakerNames) &&
    !knownSpeakerNames?.has(rawSpeakerName);
  const displayName =
    storyMode && item.role === "ai"
      ? genericSpeaker
        ? character.name
        : isNpc
          ? /（NPC）$/.test(rawSpeakerName)
            ? rawSpeakerName
            : `${rawSpeakerName}（NPC）`
          : rawSpeakerName || character.name
      : character.name;
  // 去重：后端会在后续消息里重复带上同一轮的工具记录，且每次重试的 tool_call_id
  // 都不同。按 tool_call_id 归并同一执行，保留最后一条最新状态；没有 id 的旧记录
  // 才回退到「工具名 + 参数」。不同 id 的同类调用是独立的真实执行，不能误合并。
  /*
   * 选择卡只在「当轮」渲染，但「当轮」不能简单等同于「后面没有消息」。
   *
   * 以前只要是后面还有消息就整条剔除 ask_user_choice，于是出现这种局面：
   * 模型在同一回合里先叙述两句、再发起选择，选择本身就是这一轮的结尾
   * （后面没有新消息了），可它仍然算 hasLaterMessage，卡片被滤掉，
   * 只留下输入框上一句「等待你完成上方选择」——上方却什么都没有。
   *
   * 真正该剔除的是「答案已经给出、只是同一条记录被后续消息重复带上」：
   * 只要这次调用还没有结果（仍在 running，或正挂在交互快照里等待），
   * 它就是用户此刻唯一能操作的东西，必须留下来。
   */
  const interactionSnapshotForTools = interactionSnapshot
  const sourceTools = (item.tools ?? [])
    .filter((tool) => {
      if (tool.name !== "ask_user_choice") return true
      const stillWaiting =
        tool.status === "running" ||
        Boolean(interactionSnapshotForTools.pending[tool.id])
      return stillWaiting
    })
    .filter((tool) => !isSilentDesktopVisionTool(tool.name))
  const toolList = (() => {
    const byKey = new Map<string, ToolRecord>();
    for (const tool of sourceTools ?? []) {
      const key = tool.id
        ? `id:${tool.id}`
        : `${tool.name}\u0000${tool.args}`;
      byKey.set(key, tool);
    }
    return Array.from(byKey.values());
  })();
  const chipTools = toolList.filter(
    (tool) =>
      !isInteractionTool(tool.name) &&
      !isSilentDesktopVisionTool(tool.name) &&
      // 图片工具在跑的时候由「正在生成图片…」占位负责表达，再叠一条执行记录
      // 就是同一件事说两遍，看着像在反复重新生成。
      !(IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "running") &&
      !(VIDEO_TOOL_NAMES.has(tool.name) && tool.status === "running") &&
      !(
        item.webSearch &&
        (tool.name === "web_search" || tool.name === "web_fetch")
      ) &&
      !interactionSnapshot.pending[tool.id] &&
      !interactionSnapshot.resolved[tool.id],
  );
  // 同回合的续段与上一段共用左侧留白，不再重复头像（也不画占位符），
  // 让「旁白 → 这一步的工具 → 下一句旁白」看起来是一段连续的过程。
  const continued = item.role === "ai" && item.continuedFromPrevious === true;
  const avatarSrc = character.avatarUrl ? attachUrl(character.avatarUrl) : "";
  const avatarNode = storyMode ? null : avatarSrc && failedAvatarSrc !== avatarSrc ? (
      <img
        src={avatarSrc}
        alt={character.name}
        onError={() => setFailedAvatarSrc(avatarSrc)}
        className="h-8 w-8 max-w-none shrink-0 aspect-square rounded-lg border border-(--dlg-border) object-cover"
        style={continued ? { visibility: "hidden" } : undefined}
      />
    ) : (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-(--dlg-border) text-[11px] font-medium text-white"
        style={{
          background: character.color,
          ...(continued ? { visibility: "hidden" as const } : {}),
        }}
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
  /** 图片正在生成：由下方占位槽表达，不要再出一个空光标气泡。 */
  const hasRunningImageTool = toolList.some(
    (tool) => IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "running",
  );
  /** 视频任务要在上游持续轮询，由下方占位槽负责展示进度。 */
  const hasRunningVideoTool = toolList.some(
    (tool) => VIDEO_TOOL_NAMES.has(tool.name) && tool.status === "running",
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
  /** 每条正文先拆工具日志、自评与图片，渲染时再统一排版 */
  const renderedLines = visibleLines.map((line, index) => {
    // 工具日志与正文分开渲染：判据见 utils/split-tool-process
    const { reply: rawReply, process: processLines } = splitToolProcess(line);
    // 自评标签只给引擎用，不展示（流式时连未闭合的尾巴一起切掉）
    const { clean: reportText } = parseSelfReport(rawReply, {
      streaming: item.streaming,
    });
    const replyText = stabilizeStreamingMarkdown(
      normalizeStandaloneImageMarkdown(reportText),
      item.streaming,
    );
    // 图片从正文里拆出来：文字气泡只放文字，图片单独一块。
    const { text: reply, images: replyImages } = extractMarkdownImages(replyText);
    const showBubble =
      reply.length > 0 ||
      (item.streaming &&
        index === visibleLines.length - 1 &&
        replyImages.length === 0 &&
        // 这一轮只跑工具、正文还没到：气泡里没有任何内容，只有一个光标。
        // 上方已经有「执行记录」，再留一个空气泡就是名字和「思考中」之间
        // 那段莫名其妙的空隙。
        chipTools.length === 0 &&
        !hasRunningImageTool &&
        !hasRunningVideoTool);
    return { index, processLines, reply, replyImages, showBubble };
  });
  const spokenText = item.voiceReply && !item.streaming && !item.voiceCall
    ? renderedLines.map(({ reply }) => reply).join("\n").trim() : "";
  const voiceBars = item.streaming || item.voiceCall ? [] : voiceBarsFromTools(toolList);
  const expression = (item.expression || expressionFromTools(toolList)).trim();
  const showTranscript = transcriptId === item.id;
  const inlineImageSources = new Set(
    renderedLines.flatMap((line) =>
      line.replyImages.map((image) => attachIdentity(image.url)),
    ),
  );
  // 服务端塞进正文的工具日志：并进「执行记录」折叠区，不再单独出一套样式
  const processLines = renderedLines.flatMap((line) => line.processLines);
  /*
   * 图片生成占位：generate_image / generate_selfie 在客户端执行，十几秒里
   * 消息区没有任何东西，只在工具条上留一行小字，很容易被当成卡死。
   * 这里在图片本该出现的位置先占一个槽位，出图后由 ImageMessage 顶替。
   */
  const pendingImageTool = toolList.find(
    (tool) => IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "running",
  );
  const imagesAlreadyShown = renderedLines.some(
    (line) => line.replyImages.length > 0,
  );
  const showImagePlaceholder =
    Boolean(pendingImageTool) && !item.imageUrl && !imagesAlreadyShown;
  /*
   * 图片占位延迟消失：工具状态在「running → done → 下一轮开始」之间会短暂跳变，
   * 条件直接跟随会让「正在生成图片…」一闪一闪。这里保持一段时间，
   * 真正的图片到达后由 ImageMessage 顶替，中间不再闪。
   */
  const [imagePlaceholderVisible, setImagePlaceholderVisible] = useState(false);
  useEffect(() => {
    if (showImagePlaceholder) {
      setImagePlaceholderVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setImagePlaceholderVisible(false), 600);
    return () => window.clearTimeout(timer);
  }, [showImagePlaceholder]);
  const imagePlaceholderHint = (pendingImageTool?.label ?? "").replace(
    /^生成(?:图片|自拍)[：:]\s*/,
    "",
  );
  /** 从工具参数里取尺寸，让占位槽和成品同比例，出图时不跳动 */
  const imageAspectFromArgs = (args: string | undefined) => {
    if (!args) return 3 / 4;
    try {
      const parsed = JSON.parse(args) as { size?: unknown };
      const matched = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(
        String(parsed.size ?? "").trim(),
      );
      if (matched) {
        const ratio = Number(matched[1]) / Number(matched[2]);
        if (Number.isFinite(ratio) && ratio > 0) return ratio;
      }
    } catch {
      // 参数不是合法 JSON 时退回默认比例
    }

    // 两个生图工具的默认尺寸都是 3:4 竖图
    return 3 / 4;
  };
  const imagePlaceholderAspect = imageAspectFromArgs(pendingImageTool?.args);
  /*
   * 出图结果的地址 → 画面比例。
   *
   * 占位槽按工具参数里的 size 开框，图片落地后如果从默认 3:4 重新开框、
   * 等 onLoad 再撑成真实比例，中间就是一次可见的换尺寸。这里把占位槽用的
   * 同一个比例交给 ImageMessage 当初始值，出图前后是同一个框，只在里面换内容。
   */
  const imageAspectByUrl = new Map<string, number>();
  for (const tool of toolList) {
    if (!IMAGE_TOOL_NAMES.has(tool.name) || !tool.result) continue;
    const raw = String(tool.result).trim();
    if (!raw.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(raw) as { image_url?: unknown };
      const url = String(parsed.image_url ?? "").trim();
      if (url) imageAspectByUrl.set(attachIdentity(url), imageAspectFromArgs(tool.args));
    } catch {
      // 结果不是 JSON 时忽略：没有比例也只会退回默认值
    }
  }

  /*
   * 视频生成占位与图片保持同一套视觉语言。generate_video 在客户端等待
   * 异步任务完成，期间消息正文通常还没有开始输出，不能只留一条工具记录。
   */
  const videoTools = toolList.filter((tool) =>
    VIDEO_TOOL_NAMES.has(tool.name),
  );
  const latestVideoTool = videoTools[videoTools.length - 1];
  const pendingVideoTool = videoTools.find((tool) => tool.status === "running");
  const videoMetaTool = pendingVideoTool ?? latestVideoTool;
  const showVideoPlaceholder = Boolean(pendingVideoTool) && !item.video;
  const [videoPlaceholderVisible, setVideoPlaceholderVisible] = useState(false);
  useEffect(() => {
    if (showVideoPlaceholder) {
      setVideoPlaceholderVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setVideoPlaceholderVisible(false), 600);
    return () => window.clearTimeout(timer);
  }, [showVideoPlaceholder]);
  const videoPlaceholderArgs = useMemo(() => {
    if (!videoMetaTool) return {};
    try {
      const value = JSON.parse(videoMetaTool.args || "{}") as unknown;
      return value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }, [videoMetaTool?.args]);
  const videoHasUserReference = (() => {
    const firstFrame = String(
      videoPlaceholderArgs.first_frame ?? videoPlaceholderArgs.reference_image ?? "",
    ).trim();
    if (firstFrame || item.imageUrl) return true;
    return renderedLines.some((line) => line.replyImages.length > 0);
  })();
  const videoReferenceSource = (() => {
    const firstFrame = String(
      videoPlaceholderArgs.first_frame ?? videoPlaceholderArgs.reference_image ?? "",
    ).trim();
    if (firstFrame) return firstFrame;
    if (item.imageUrl) return item.imageUrl;
    const replyImage = renderedLines
      .flatMap((line) => line.replyImages)
      .map((image) => image.url)
      .find(Boolean);
    if (replyImage) return replyImage;
    if (
      videoPlaceholderArgs.use_character_image === true &&
      character.avatarUrl
    ) {
      return character.avatarUrl;
    }
    return "";
  })();
  const inferredVideoAspect = useImageAspectRatio(
    videoReferenceSource ? attachUrl(videoReferenceSource) : "",
    0,
  );
  const videoPlaceholderMeta = (() => {
    if (!videoMetaTool) {
      return { hint: "", aspect: 16 / 9, hasHint: false };
    }

    const parsed = videoPlaceholderArgs;

    const subject = String(parsed.subject ?? "").trim();
    const action = String(parsed.action ?? "").trim();
    const scene = String(parsed.scene ?? "").trim();
    const camera = String(parsed.camera ?? "").trim();
    const style = String(parsed.style ?? "").trim();
    const labelHint = (videoMetaTool.label ?? "")
      .replace(/^生成视频[：:]\s*/, "")
      .trim();
    const intentText = [subject, action, scene, camera, style, labelHint].join(" ");
    const verticalNineSixteen = /(?:^|\D)9\s*[:：x×/]\s*16(?:\D|$)|竖屏短视频|手机竖屏/i.test(
      intentText,
    );
    const portraitIntent = /自拍|手机前置|前置镜头|前置摄像头|portrait/i.test(
      intentText,
    );
    const declaredAspect =
      parsed.aspect_ratio === "9:16"
        ? 9 / 16
        : parsed.aspect_ratio === "1:1"
          ? 1
          : parsed.aspect_ratio === "16:9"
            ? 16 / 9
            : 0;
    const aspect =
      declaredAspect > 0
        ? declaredAspect
        : verticalNineSixteen
          ? 9 / 16
          : videoHasUserReference && inferredVideoAspect > 0
            ? inferredVideoAspect
            : portraitIntent
              ? 3 / 4
              : inferredVideoAspect > 0
                ? inferredVideoAspect
                : videoReferenceSource
                  ? 3 / 4
                  : 16 / 9;

    return {
      hint: [subject, action].filter(Boolean).join(" · ") || labelHint,
      aspect,
      hasHint:
        declaredAspect > 0 ||
        verticalNineSixteen ||
        portraitIntent ||
        videoHasUserReference,
    };
  })();

  /*
   * 刷新页面后，正在跑的图片生成会被历史转换标成「已中断」。
   * 这时候如果什么都不画，用户看到的就是一条没有图的空白消息，很像出错了。
   * 这里补一个中断占位，明确告诉用户「图没出来，可以重试」。
   */
  const interruptedImageTool =
    !pendingImageTool && !item.imageUrl && !imagesAlreadyShown
      ? toolList.find(
          (tool) =>
            IMAGE_TOOL_NAMES.has(tool.name) &&
            tool.status === "error" &&
            /interrupted|中断/i.test(String(tool.result ?? "")),
        )
      : undefined;

  /*
   * 生图工具失败（上游 502、超时等）：占位槽只跟随 running 状态，
   * 工具一结束占位就消失、又没有成品图顶替，界面退回「思考中」，
   * 用户完全不知道图已经失败了。这里在占位原来的位置留一张失败卡，
   * 占位淡出后无缝接上。同条消息里已有成功出图时不显示，避免
   * 「先失败、重试成功」还挂着一张失败卡。
   */
  const failedImageTool =
    !pendingImageTool &&
    !interruptedImageTool &&
    !item.imageUrl &&
    !imagesAlreadyShown &&
    !toolList.some(
      (tool) => IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "done",
    )
      ? [...toolList]
          .reverse()
          .find(
            (tool) =>
              IMAGE_TOOL_NAMES.has(tool.name) && tool.status === "error",
          )
      : undefined;
  const failedImageHint = (() => {
    if (!failedImageTool) return "";
    const raw = String(failedImageTool.result ?? "");
    let detail = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        detail = parsed.error;
      }
    } catch {
      // 结果不是 JSON 时按原文判断
    }
    if (/502|503|504|upstream|temporarily unavailable|暂时不可用/i.test(detail)) {
      return "图片服务暂时不可用，这张没能生成出来。本次未扣积分，过一会儿让我再拍一张就好。";
    }
    if (/timed out|timeout|超时/i.test(detail)) {
      return "连接图片服务超时，这张没能生成出来。本次未扣积分，可以让我再试一次。";
    }
    if (/审核|moderation|inappropriate|sensitive/i.test(detail)) {
      return "这张没能通过图片审核。本次未扣积分，换个衣服或构图再拍吧。";
    }
    return "这张没能生成出来。本次未扣积分，可以让我再试一次。";
  })();
  // 失败/中断占位与生成占位同比例同尺寸，失败时原地换文案，高度不塌。
  const failedImageAspect = imageAspectFromArgs(failedImageTool?.args);
  const interruptedImageAspect = imageAspectFromArgs(interruptedImageTool?.args);

  /*
   * 页面刷新会把正在执行的工具在历史转换时标成中断（没有可恢复的客户端 Promise）。
   * 如果服务端这一轮还在等结果（pendingToolCalls），这些调用其实还能继续：
   * 原 tool_call_id 和参数都在，重跑一次把结果回传就能续上整轮。
   */
  const resumableInterruptedTools =
    item.role === "ai" && item.pendingToolCalls && onResumeTools
      ? toolList.filter(
          (tool) =>
            tool.status === "error" &&
            /"interrupted"\s*:\s*true|中断/i.test(String(tool.result ?? "")) &&
            tool.name !== "ask_user_choice" &&
            tool.name !== "request_user_approval",
        )
      : [];

  /*
   * 空壳消息：既没有正文、图片、推理，也没有可展示的工具记录。
   * 发送时预建的空流式气泡、工具轮提交的空正文消息都属于这一类，
   * 渲染出来只是一个「头像 + 角色名」的空行，正文区留一段空白。
   * 首字到达前的等待反馈交给时间线末尾的「思考中」占位。
   */
  const isEmptyAiShell =
    item.role === "ai" &&
    rawMessageText.trim() === "" &&
    toolList.length === 0 &&
    !item.imageUrl &&
    !item.reasoning &&
    !item.webSearch;
  if (isEmptyAiShell) return null;

  /*
   * 「只有执行记录、正文还没到」的中间态与有正文时共用同一套紧凑小字
   * 执行行（无气泡背景），全场景样式统一。
   */
  const hasVisibleTurnBody =
    renderedLines.some((line) => line.showBubble || line.replyImages.length > 0) ||
    Boolean(item.imageUrl) ||
    showImagePlaceholder ||
    imagePlaceholderVisible ||
    showVideoPlaceholder ||
    videoPlaceholderVisible ||
    Boolean(interruptedImageTool) ||
    Boolean(failedImageTool) ||
    resumableInterruptedTools.length > 0 ||
    Boolean(waitingForUser) ||
    Boolean(item.webSearch) ||
    Boolean(fallbackChoice) ||
    toolList.some((tool) => !chipTools.includes(tool));
  /*
   * 状态区接管本回合过程时，只有执行记录、还没有正文的中间态整条不渲染：
   * 过程已经在状态区里说了，这里再留一个「名字 + 空行」只是重复占高度。
   * 带交互卡、图片占位这类实质内容的（hasVisibleTurnBody）照常渲染。
   */
  if (statusAreaActive && !hasVisibleTurnBody && !item.voiceCall) return null;
  const hasChipsRow =
    !statusAreaActive &&
    (Boolean(item.reasoning && !continued) ||
      chipTools.length > 0 ||
      processLines.length > 0);
  const chipsRow = (
    <div className="dialogue-process flex min-w-0 max-w-full flex-wrap items-center gap-x-1 gap-y-1">
      {item.reasoning && !continued && (
        <ReasoningBlock
          messageId={String(item.id)}
          reasoning={item.reasoning}
          expanded={reasoningExpanded}
          streaming={itemStreaming}
          inline
          onToggle={() => setReasoningExpanded((value) => !value)}
        />
      )}
      {(chipTools.length > 0 || processLines.length > 0) && (
        <ToolChips
          tools={chipTools}
          extraLines={processLines}
          // 工具执行轮里消息自身不在流式输出（item.streaming=false），
          // 但整个回合还在进行（turnActive=true）。用 turnActive 才能在
          // 「让我想想…+执行 N 步」阶段自动展开，完成后自动折叠。
          live={turnActive || itemStreaming}
          inline
        />
      )}
    </div>
  );
  const costMetaNode = showCostMeta ? (
    <MessageCostMeta
      streaming={item.streaming}
      active={turnActive}
      timestamp={item.timestamp}
      turnStartedAt={item.role === "ai" ? item.turnStartedAt : undefined}
      livePoints={item.livePoints}
      pointsConsumed={item.pointsConsumed}
      remainingPoints={item.remainingPoints}
      elapsedMs={item.elapsedMs}
    />
  ) : null;
  const compactVoiceMessage = Boolean(spokenText) && !showTranscript;

  /*
   * 图片槽位固定排在回复文字前面，按发生顺序显示。
   *
   * 工具先跑、模型后回复：生成中占位在上、流式回复在下；回合收尾后
   * 多段合并成一条消息，正文是工具之后的最终回复。如果这里仍按
   * 「文字 → 占位」渲染，回复完文字就会翻到占位上面，顺序全乱。
   * 占位、失败占位、成品图共用同一个槽位，位置从头到尾不动。
   */
  /*
   * 正文里工具生成的成品图统一提到所有文字气泡前面。
   * 只提到它所在那一行前面不够：回复有两段文字时，第一段仍在图上面，
   * 变成「消息 → 图片 → 消息」，和生成时的「图片 → 消息 → 消息」对不上。
   */
  const hoistedToolImages = [
    ...new Map(
      renderedLines
        .flatMap((line) => line.replyImages)
        .filter((image) => imageAspectByUrl.has(attachIdentity(image.url)))
        .map((image) => [attachIdentity(image.url), image] as const),
    ).values(),
  ];
  const imageSlotNode = (
    <>
      {!failedImageTool &&
        !interruptedImageTool &&
        (showImagePlaceholder ||
          (imagePlaceholderVisible &&
            !item.imageUrl &&
            !imagesAlreadyShown)) && (
          <ImageGenerationPlaceholder
            hint={imagePlaceholderHint}
            aspect={imagePlaceholderAspect}
          />
        )}
      {interruptedImageTool && (
        <ImageGenerationPlaceholder
          status="failed"
          title="图片生成已中断"
          hint="页面刷新后这张图没能拍完。想继续的话，让我再拍一张就好。"
          aspect={interruptedImageAspect}
        />
      )}
      {failedImageTool && (
        <ImageGenerationPlaceholder
          status="failed"
          hint={failedImageHint}
          aspect={failedImageAspect}
        />
      )}
      {item.imageUrl && !inlineImageSources.has(attachIdentity(item.imageUrl)) && (
        <ImageMessage
          imageUrl={item.imageUrl}
          initialRatio={imageAspectByUrl.get(attachIdentity(item.imageUrl))}
          plain
        />
      )}
      {hoistedToolImages.map((image, imageIndex) => (
        <ImageMessage
          key={`${item.id}-tool-img-${imageIndex}`}
          imageUrl={image.url}
          initialRatio={imageAspectByUrl.get(attachIdentity(image.url))}
          plain
        />
      ))}
    </>
  );

  return (
    <>
      <div className={`${compactVoiceMessage ? "voice-message " : ""}flex w-full items-start gap-2`}>
        {avatarNode}
        <div className="min-w-0 flex-1">
          {/* 名字、记忆与气泡共用同一条左边缘，头像和标题并排。
              续段把名字藏起来时不能再留一行高度，否则「气泡 → 下一组标签」
              之间会空出一截，只有 visibility:hidden 是去掉了字却留着坑。 */}
          {!continued || liveStatus ? (
            <div className={`flex flex-wrap items-center gap-2 ${continued ? "" : "min-h-3"}`}>
              {!continued && (
                <span className="text-[12px] font-semibold leading-5" style={{ color: character.color }}>
                  {displayName}
                </span>
              )}
              {!continued && expression && (
                <span className="text-[13px] leading-5" title="表情" aria-label={`表情 ${expression}`}>{expression}</span>
              )}
              {liveStatus}
              {!continued && <MemoryBadge count={item.memoryUsed} />}
            </div>
          ) : null}

          <div className="mt-1 space-y-1.5">
            {/*
             * 同一回合被拆成「旁白 → 工具 → 答复」多段时，续段不再重复
             * 思考过程。
             *
             * 推理是这一轮整体的（后端按轮下发，不是按段），每段都画一遍
             * 就会看到上下两组一模一样的「思考过程」夹着一句「让我想想…」，
             * 视线全被重复标签切碎。续段自己的工具记录仍然保留——那是这一步
             * 真实发生的事，不能丢。
             */}
            {/* 工具执行行全场景统一紧凑小字样式（无气泡背景），
                无正文中间态与有正文时一致，不再套大气泡。 */}
            {hasChipsRow ? chipsRow : null}
            <WebSearchSources
              summary={item.webSearch}
              onOpenLink={onOpenLink}
            />

            {spokenText && voiceBars.length === 0 && (
              <VoiceReply key={item.id} speechKey={item.lines.join("\n")} text={spokenText} agentId={agentId}
                expanded={showTranscript} onExpand={(open) => setTranscriptId(open ? item.id : null)} />
            )}
            {voiceBars.map((bar) => (
              <VoiceReply
                key={bar.key}
                speechKey={`${item.id}-${bar.key}-${bar.text}`}
                text={bar.text}
                agentId={agentId ?? item.agentId}
                initialSeconds={bar.durationSeconds}
                emotion={bar.emotion}
                intensity={bar.intensity}
                expression={bar.expression}
                audioUrl={bar.audioUrl}
                audioPath={bar.audioPath}
                voiceProfileVersion={bar.voiceProfileVersion}
                cacheKey={bar.cacheKey}
                cacheHit={bar.cacheHit}
                expanded={showTranscript}
                onExpand={(open) => setTranscriptId(open ? item.id : null)}
              />
            ))}
            {imageSlotNode}
            {renderedLines.map(({ index, reply, replyImages, showBubble }) => {
              // 工具生成的成品图已统一提到所有气泡前面（imageSlotNode），
              // 这里只剩正文里其他图片，仍跟在气泡后面。
              const otherImages = replyImages.filter(
                (image) => !imageAspectByUrl.has(attachIdentity(image.url)),
              );
              return (
              // key 跟着「合并块」的稳定标识走。用 item.id 时，工具轮每追加一条
              // 消息、owner 换成新消息，整段气泡就会重新挂载一次：展开的执行记录
              // 被收起、文字重新排版。改用 dialogueMessageKey 后节点原地更新。
              <div key={`${dialogueMessageKey(item)}-${index}`} className="space-y-1">
                {showBubble && (!spokenText || showTranscript) && (
                  <div
                    className={`markdown-body w-fit max-w-[94%] sm:max-w-[85%] rounded-2xl rounded-tl-md border border-(--dlg-bubble-assistant-border) bg-(--dlg-bubble-assistant-bg) px-3.5 py-2 text-[14px] font-light leading-[1.7] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)] ${
                      item.voiceCall
                        ? "flex items-start gap-2"
                        : ""
                    }`}
                  >
                    {item.voiceCall && (
                      <Phone className="mt-0.5 size-4 shrink-0 text-(--dlg-text-muted)" />
                    )}
                    {reply && (
                      <div className="dialogue-reply min-w-0">
                        <StreamingMarkdown
                          text={markActionSpans(reply)}
                          streaming={item.streaming}
                          components={markdownComponents}
                        />
                      </div>
                    )}
                    {!reply && item.streaming && (
                      <span className="inline-block h-4 w-0.5 animate-pulse bg-current" />
                    )}
                  </div>
                )}
                {otherImages.map((image, imageIndex) => (
                  <ImageMessage
                    key={`${item.id}-${index}-img-${imageIndex}`}
                    imageUrl={image.url}
                    initialRatio={imageAspectByUrl.get(attachIdentity(image.url))}
                    plain
                  />
                ))}
              </div>
              );
            })}
            {(showVideoPlaceholder ||
              (videoPlaceholderVisible && !item.video)) && (
              <VideoGenerationPlaceholder
                hint={videoPlaceholderMeta.hint}
                aspect={videoPlaceholderMeta.aspect}
              />
            )}
            {resumableInterruptedTools.length > 0 && onResumeTools && (
              <div className="flex w-fit max-w-full flex-col gap-1.5 rounded-2xl border border-dashed border-(--dlg-border) bg-(--dlg-surface)/60 px-3.5 py-2.5">
                <span className="text-[12.5px] font-medium text-(--dlg-text)">
                  工具执行被页面刷新打断
                </span>
                <span className="text-[11px] leading-snug text-(--dlg-text-muted)">
                  这一轮还在等服务端的结果。继续执行会按原参数把中断的{" "}
                  {resumableInterruptedTools.length} 个工具再跑一遍。
                </span>
                <button
                  type="button"
                  onClick={() => onResumeTools(resumableInterruptedTools)}
                  className="mt-0.5 w-fit rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-2.5 py-1 text-[11.5px] text-(--dlg-text) transition-colors hover:border-(--color-accent)"
                >
                  继续执行
                </button>
              </div>
            )}
            {/* 等待用户操作时给一条明确的对话气泡，避免只剩一个转圈的工具卡片 */}
            {waitingForUser && (
              <div className="w-fit max-w-[85%] rounded-2xl border border-(--dlg-bubble-assistant-border) bg-(--dlg-bubble-assistant-bg) px-3.5 py-2 text-[14px] font-light leading-[1.7] text-(--dlg-text) shadow-[var(--dlg-bubble-assistant-shadow)]">
                <p>需要你在浏览器里登录一下，我就在这儿等着。</p>
                <p className="mt-1 text-[12px] font-normal text-(--dlg-text-muted)">
                  登录好了我会自己继续，你不用特意叫我。
                </p>
              </div>
            )}
            {item.video && (
              <VideoMessage
                video={item.video}
                initialAspect={
                  videoPlaceholderMeta.hasHint
                    ? videoPlaceholderMeta.aspect
                    : undefined
                }
              />
            )}
            {/* 只渲染「工具条没覆盖的那些」。此前用全量 toolList，审批类工具
                （terminal_exec 等，不在 INTERACTION_TOOL_NAMES 里）会同时出现在
                工具条和结果卡中；刷新后交互快照清空，同一次调用就被渲染两遍。 */}
            {toolList
              .filter((tool) => !chipTools.includes(tool))
              .map((tool) => (
                <InteractionCard
                  key={tool.id || `${tool.name}:${tool.args}`}
                  tool={tool}
                  onResolvePersisted={onResolveInteraction}
                  onFallbackSelect={onSelectChoice}
                />
              ))}
            {fallbackChoice && onSelectChoice && (
              <FallbackChoiceCard
                choice={fallbackChoice}
                onSelect={onSelectChoice}
              />
            )}
            {costMetaNode && compactVoiceMessage ? (
              <div className="voice-reply-meta">{costMetaNode}</div>
            ) : costMetaNode}
          </div>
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
