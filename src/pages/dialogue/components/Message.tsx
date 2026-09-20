import { useEffect, useRef, useState } from "react";
import { Copy, Sparkles } from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  characters,
  type DialogueCharacter,
  type DialogueMessage,
} from "../data";
import DialogueIconButton from "./DialogueIconButton";
import { ToolChips } from "./MessageBubble";
import ReasoningBlock from "./ReasoningBlock";
import { attachUrl } from "@/utils/attach";
import { normalizeMarkdownSource, SAFE_REHYPE_PLUGINS } from "@/utils/markdown";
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

interface MessageProps {
  item: DialogueMessage;
  isLatest: boolean;
  streamMode?: boolean;
  characterOverride?: DialogueCharacter;
}

export default function Message({
  item,
  characterOverride,
}: MessageProps) {
  const [copied, setCopied] = useState(false);
  const [reasoningExpanded, setReasoningExpanded] = useState(true);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  if (item.role === "narration") {
    return (
      <div className="flex justify-center animate-fade-up">
        <div className="max-w-[80%] rounded-xl bg-(--dlg-surface)/60 px-5 py-3 text-center text-[13px] italic leading-loose tracking-wide text-(--dlg-text-muted) ring-1 ring-(--dlg-border)">
          <div className="mb-2 flex items-center justify-center gap-1.5 text-[10px] not-italic tracking-[0.24em] text-(--dlg-accent-text)">
            <Sparkles
              className="size-3.5"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            旁白
          </div>
          <div className="whitespace-pre-wrap">{item.text}</div>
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
        <div className="relative max-w-[70%] text-right">
          <div className="mb-2 text-[10px] uppercase tracking-[0.25em] text-(--dlg-text-faint)">
            你
          </div>
          <p className="text-[16px] font-light leading-relaxed text-(--dlg-text)">
            {item.text}
          </p>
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

  const character =
    characterOverride ??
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
  return (
    <div className="animate-fade-up">
      <div className="mb-3 flex items-center gap-3">
        <span
          className="h-px w-6"
          style={{ background: character.color, opacity: 0.5 }}
        />
        <span
          className="text-[11px] uppercase tracking-[0.3em]"
          style={{ color: character.color }}
        >
          {character.name}
        </span>
      </div>
      <div className="space-y-3 pl-9">
        {item.reasoning && (
          <ReasoningBlock
            messageId={String(item.id)}
            reasoning={item.reasoning}
            expanded={reasoningExpanded}
            onToggle={() => setReasoningExpanded((value) => !value)}
          />
        )}
        {(item.tools?.length ?? 0) > 0 && <ToolChips tools={item.tools} />}
        {item.lines.map((line, index) => (
          <div
            key={`${item.id}-${index}`}
            className="markdown-body w-fit max-w-[86%] rounded-2xl rounded-tl-sm border border-(--dlg-border) bg-(--dlg-surface-strong) px-4 py-3 text-[16px] font-light leading-[1.9] text-(--dlg-text)"
          >
            {item.streaming ? (
              <span className="whitespace-pre-wrap">{line}</span>
            ) : (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={SAFE_REHYPE_PLUGINS}
                components={MARKDOWN_COMPONENTS}
              >
                {normalizeMarkdownSource(line)}
              </ReactMarkdown>
            )}
          </div>
        ))}
        {item.imageUrl && (
          <button
            type="button"
            onClick={() => window.open(attachUrl(item.imageUrl ?? ""), "_blank")}
            className="block max-w-[86%] cursor-zoom-in overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) p-0"
            title="查看原图"
          >
            <img
              src={attachUrl(item.imageUrl)}
              alt="生成图片"
              className="max-h-[440px] w-full object-contain"
            />
          </button>
        )}
      </div>
    </div>
  );
}
