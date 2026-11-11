import { ChevronLeft, PanelRightOpen } from "lucide-react";
import type { DialogueConversation } from "../data";
import ConversationAvatar from "./ConversationAvatar";

interface AgentQuickCardProps {
  conversation?: DialogueConversation;
  title: string;
  tagline?: string;
  persona?: { stage?: string; mood?: string; availability?: string } | null;
  lifeEnabled: boolean;
  onOpen: () => void;
}

/**
 * 角色面板收起后的悬停速览。
 * 只保留「是谁 / 现在什么状态 / 打开面板」三层信息，关系细节留在面板里。
 */
export default function AgentQuickCard({
  conversation,
  title,
  tagline,
  persona,
  lifeEnabled,
  onOpen,
}: AgentQuickCardProps) {
  return (
    <div className="dialogue-popover dialogue-popover--right w-[min(288px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-panel) shadow-2xl backdrop-blur-2xl">
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        {conversation ? (
          <ConversationAvatar conversation={conversation} size="lg" />
        ) : (
          <span className="grid size-10 place-items-center rounded-full bg-(--dlg-surface-strong) text-sm text-(--dlg-text-mid)">
            {Array.from(title)[0] || "角"}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-(--dlg-text)">
            {title}
          </p>
          <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed text-(--dlg-text-muted)">
            {tagline ||
              (lifeEnabled ? "TA 的虚拟生命正在运行" : "查看角色与关系记忆")}
          </p>
        </div>
      </div>

      {(persona?.stage ||
        persona?.mood ||
        persona?.availability === "asleep" ||
        lifeEnabled) && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
          {persona?.stage && (
            <span className="rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[9.5px] text-(--color-accent)">
              {persona.stage}
            </span>
          )}
          {persona?.mood && (
            <span className="rounded-full bg-(--dlg-surface) px-2 py-0.5 text-[9.5px] text-(--dlg-text-muted)">
              心情 · {persona.mood}
            </span>
          )}
          {persona?.availability === "asleep" && (
            <span className="rounded-full bg-(--dlg-surface) px-2 py-0.5 text-[9.5px] text-(--dlg-text-muted)">
              睡着了
            </span>
          )}
          {lifeEnabled && (
            <span className="rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-[9.5px] text-(--color-accent)">
              虚拟生命运行中
            </span>
          )}
        </div>
      )}

      <div className="border-t border-(--dlg-border-soft) p-2">
        <button
          type="button"
          onClick={onOpen}
          className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <PanelRightOpen className="size-3.5" strokeWidth={1.8} />
          打开角色面板
          <ChevronLeft className="size-3 opacity-60" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
}
