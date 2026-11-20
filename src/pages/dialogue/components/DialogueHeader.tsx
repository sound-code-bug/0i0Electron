import { MoreHorizontal, PanelLeft, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import DialogueIconButton from "./DialogueIconButton";
import ConversationQuickMenu from "./ConversationQuickMenu";
import type { DialogueConversation } from "../data";

interface DialogueHeaderProps {
  leftOpen: boolean;
  rightOpen: boolean;
  /** 顶栏显示的会话名（纯展示） */
  title: string;
  /** 服务端虚拟生命快照：关系阶段 / 心情 / 可用性 / 当前生活场景（纯展示） */
  persona?: {
    stage?: string;
    mood?: string;
    availability?: string;
    scene?: string;
    sceneNote?: string;
    sceneText?: string;
    conversationScene?: string;
  } | null;
  /** 当前会话身份色：标题前的状态点 */
  accentColor?: string;
  browserOpen: boolean;
  conversations: DialogueConversation[];
  activeId: string;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleBrowser: () => void;
}

/**
 * 顶栏只保留三个动作：会话列表、侧边浏览器、角色信息。
 * 「⋯」直接切换右侧角色信息面板，不再弹出二级菜单，
 * 避免为了看信息还要先点开列表再选一次。
 */
export default function DialogueHeader({
  leftOpen,
  rightOpen,
  title,
  persona,
  accentColor,
  browserOpen,
  conversations,
  activeId,
  onSelectConversation,
  onCreateConversation,
  onToggleLeft,
  onToggleRight,
  onToggleBrowser,
}: DialogueHeaderProps) {
  // 睡了就只报睡；醒着时把“她此刻在做什么”作为随机生活场景显示。
  const fullLifeScene = (persona?.sceneText || persona?.sceneNote || "").trim();
  const lifeScene =
    persona?.availability === "asleep"
      ? "睡着了"
      : fullLifeScene
        ? fullLifeScene
        : persona?.scene
          ? persona.scene === "出去走走"
            ? "在外面走走"
            : persona.scene === "想找你说话"
              ? "想找你说话"
              : `在${persona.scene}`
          : persona?.availability === "busy"
            ? "在忙"
            : "";
  const personaText = [
    persona?.stage,
    persona?.mood,
    persona?.conversationScene,
    lifeScene,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <header className="relative z-30 flex min-h-14 shrink-0 items-center gap-2 border-b border-(--dlg-border-soft) bg-(--dlg-panel) px-2 py-1.5 backdrop-blur-xl sm:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {leftOpen ? (
          <DialogueIconButton
            icon={PanelLeft}
            label="收起会话列表"
            active
            onClick={onToggleLeft}
            size="md"
          />
        ) : (
          <ConversationQuickMenu
            conversations={conversations}
            activeId={activeId}
            onSelect={onSelectConversation}
            onExpand={onToggleLeft}
            onCreate={onCreateConversation}
          />
        )}

        <div className="ml-0.5 min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            {accentColor && (
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{
                  background: accentColor,
                  boxShadow: `0 0 8px color-mix(in srgb, ${accentColor} 55%, transparent)`,
                }}
                aria-hidden="true"
              />
            )}
            <h1
              title={title}
              className="truncate text-[13px] font-semibold leading-4 tracking-[-0.01em] text-(--dlg-text)"
            >
              {title}
            </h1>
          </div>
          {personaText && (
            <p
              title={personaText}
              className="mt-0.5 whitespace-normal break-words text-[10px] leading-3.5 text-(--dlg-text-muted)"
            >
              {personaText}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <DialogueIconButton
          icon={PanelRightOpen}
          label={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          active={browserOpen}
          onClick={onToggleBrowser}
          size="md"
        />

        {/* 「⋯」= 角色信息面板开关：一步直达，不再弹二级列表 */}
        <button
          type="button"
          aria-label={rightOpen ? "收起角色信息" : "角色信息"}
          title={rightOpen ? "收起角色信息" : "角色信息"}
          aria-pressed={rightOpen}
          onClick={onToggleRight}
          className={cn(
            "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
            rightOpen
              ? " text-(--dlg-text)"
              : "text-(--dlg-text-muted) hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text)",
          )}
        >
          <MoreHorizontal className="size-4" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
