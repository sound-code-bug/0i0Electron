import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  IdCard,
  MonitorCog,
  Moon,
  MoreHorizontal,
  PanelLeft,
  PanelRightOpen,
  Sun,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { attachUrl } from "@/utils/attach";
import type { ThemeMode } from "@/contexts/ThemeContext";
import DialogueIconButton from "./DialogueIconButton";
import AgentQuickCard from "./AgentQuickCard";
import ConversationQuickMenu from "./ConversationQuickMenu";
import type { DialogueCharacter, DialogueConversation } from "../data";
import { getConversationDisplay } from "../utils/conversation-display";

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
  roleplayCharacter?: DialogueCharacter;
  /** 角色头像缺失时的兜底文字 */
  fallbackAvatar?: string;
  /** 当前会话身份色：标题前的状态点 */
  accentColor?: string;
  browserOpen: boolean;
  /** 当前会话：折叠态的会话头像与角色速览共用 */
  conversation?: DialogueConversation;
  conversations: DialogueConversation[];
  activeId: string;
  tagline?: string;
  lifeEnabled: boolean;
  /** 当前主题模式，供「更多」菜单里的外观切换使用 */
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleBrowser: () => void;
}

/**
 * 顶栏只保留三个动作：会话列表、侧边浏览器、角色面板。
 * 列表收起后，左侧按钮变成当前会话头像（悬停看最近聊天，点击展开列表）；
 * 角色面板收起后，右侧头像悬停给出角色速览。
 */
export default function DialogueHeader({
  leftOpen,
  rightOpen,
  title,
  persona,
  roleplayCharacter,
  fallbackAvatar,
  accentColor,
  browserOpen,
  conversation,
  conversations,
  activeId,
  tagline,
  lifeEnabled,
  themeMode,
  onThemeModeChange,
  onSelectConversation,
  onCreateConversation,
  onToggleLeft,
  onToggleRight,
  onToggleBrowser,
}: DialogueHeaderProps) {
  const [agentHovered, setAgentHovered] = useState(false);
  /**
   * 仿微信：头像「聊天信息」和「⋯ 更多」各开各的弹层。
   * 点头像只出信息卡，不再直接把整个右侧面板拉出来。
   */
  const [popover, setPopover] = useState<"info" | "more" | null>(null);
  const infoRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popover) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (infoRef.current?.contains(target)) return;
      if (moreRef.current?.contains(target)) return;
      setPopover(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopover(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [popover]);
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

  const avatarUrl = roleplayCharacter?.avatarUrl;
  const conversationDisplay = conversation
    ? getConversationDisplay(conversation)
    : undefined;
  const avatarText =
    conversationDisplay?.avatar ||
    roleplayCharacter?.avatar ||
    fallbackAvatar ||
    "角";
  const avatarNode = avatarUrl ? (
    <img
      src={attachUrl(avatarUrl)}
      alt={roleplayCharacter?.name ?? "角色头像"}
      className="size-full object-cover"
    />
  ) : (
    avatarText
  );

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

      {/*
        右上角仿微信：聊天信息（头像 + 箭头）、侧边浏览器、更多「⋯」。
        按钮不带描边，只靠悬停浅底区分；点头像只出信息卡，不会直接拉开侧栏。
      */}
      <div className="flex shrink-0 items-center gap-0.5">
        <div
          ref={infoRef}
          className="relative"
          onMouseEnter={() => {
            if (!rightOpen && !popover) setAgentHovered(true);
          }}
          onMouseLeave={() => setAgentHovered(false)}
        >
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={popover === "info"}
            aria-label="聊天信息"
            title="聊天信息"
            onClick={() => {
              setAgentHovered(false);
              setPopover((value) => (value === "info" ? null : "info"));
            }}
            className={cn(
              "group/agent flex h-8 shrink-0 cursor-pointer items-center gap-0.5 rounded-lg pl-0.5 pr-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
              popover === "info" || rightOpen
                ? "bg-(--dlg-hover)"
                : "hover:bg-(--dlg-hover)",
            )}
          >
            <span
              className={cn(
                "grid size-7 place-items-center overflow-hidden rounded-full text-[11px] font-medium transition-shadow",
                rightOpen && "ring-2 ring-(--color-accent)/45",
              )}
              style={
                !avatarUrl && conversationDisplay
                  ? {
                      color: conversationDisplay.color,
                      background: `color-mix(in srgb, ${conversationDisplay.color} 16%, transparent)`,
                    }
                  : undefined
              }
            >
              {avatarNode}
            </span>
            <ChevronDown
              className={cn(
                "hidden size-3 shrink-0 text-(--dlg-text-faint) transition-transform duration-200 sm:block",
                (popover === "info" || rightOpen) && "rotate-180",
              )}
              strokeWidth={2}
              aria-hidden="true"
            />
          </button>

          {!rightOpen && !popover && agentHovered && conversation && (
            <div className="absolute right-0 top-full z-50 pt-2">
              <AgentQuickCard
                conversation={conversation}
                title={title}
                tagline={tagline}
                persona={persona}
                lifeEnabled={lifeEnabled}
                onOpen={() => {
                  setAgentHovered(false);
                  onToggleRight();
                }}
              />
            </div>
          )}

          {popover === "info" && (
            <div className="absolute right-0 top-full z-50 mt-2 w-[min(17rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-2xl">
              <div className="flex items-center gap-2.5 px-2.5 pb-3 pt-2">
                <span
                  className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-[12px] font-medium"
                  style={
                    !avatarUrl && conversationDisplay
                      ? {
                          color: conversationDisplay.color,
                          background: `color-mix(in srgb, ${conversationDisplay.color} 16%, transparent)`,
                        }
                      : undefined
                  }
                >
                  {avatarNode}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-(--dlg-text)">
                    {title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-(--dlg-text-muted)">
                    {personaText || tagline || "当前对话"}
                  </p>
                </div>
              </div>

              <div className="my-0.5 h-px bg-(--dlg-border-soft)" />

              <button
                type="button"
                onClick={() => {
                  setPopover(null);
                  if (!rightOpen) onToggleRight();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
              >
                <IdCard
                  className="size-3.5 shrink-0 text-(--dlg-text-muted)"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">角色详情</span>
                {rightOpen && (
                  <Check
                    className="size-3.5 shrink-0 text-(--color-accent)"
                    strokeWidth={2.4}
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          )}
        </div>

        <DialogueIconButton
          icon={PanelRightOpen}
          label={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          active={browserOpen}
          onClick={onToggleBrowser}
          size="md"
        />

        <div ref={moreRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={popover === "more"}
            aria-label="更多"
            title="更多"
            onClick={() => setPopover((value) => (value === "more" ? null : "more"))}
            className={cn(
              "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
              popover === "more"
                ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                : "bg-(--dlg-hover) text-(--dlg-text-muted) hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text)",
            )}
          >
            <MoreHorizontal className="size-4" strokeWidth={2} aria-hidden="true" />
          </button>

          {popover === "more" && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-2 w-[min(15rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-2xl"
            >
              <HeaderMenuItem
                icon={PanelLeft}
                label="会话列表"
                checked={leftOpen}
                onSelect={() => {
                  onToggleLeft();
                  setPopover(null);
                }}
              />
              <HeaderMenuItem
                icon={IdCard}
                label="角色信息"
                checked={rightOpen}
                onSelect={() => {
                  onToggleRight();
                  setPopover(null);
                }}
              />
              <HeaderMenuItem
                icon={PanelRightOpen}
                label="侧边浏览器"
                checked={browserOpen}
                onSelect={() => {
                  onToggleBrowser();
                  setPopover(null);
                }}
              />

              <div className="my-1 h-px bg-(--dlg-border-soft)" />

              <div className="px-2.5 pb-1 pt-1 text-[10px] text-(--dlg-text-faint)">
                外观
              </div>
              <div className="flex items-center gap-1 px-1.5 pb-1.5">
                {HEADER_THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = themeMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onThemeModeChange(option.value)}
                      className={cn(
                        "flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md text-[11px] transition-colors",
                        active
                          ? "bg-(--color-accent)/12 text-(--color-accent)"
                          : "text-(--dlg-text-muted) hover:bg-(--dlg-hover) hover:text-(--dlg-text)",
                      )}
                      aria-pressed={active}
                    >
                      <Icon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

const HEADER_THEME_OPTIONS: {
  value: ThemeMode;
  label: string;
  icon: typeof Sun;
}[] = [
  { value: "light", label: "明亮", icon: Sun },
  { value: "dark", label: "黑暗", icon: Moon },
  { value: "system", label: "跟随", icon: MonitorCog },
];

/** 「更多」菜单里的一行：左侧图标 + 名称，右侧显示开 / 关 */
function HeaderMenuItem({
  icon: Icon,
  label,
  checked,
  onSelect,
}: {
  icon: typeof Sun;
  label: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onSelect}
      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-(--dlg-text) transition-colors hover:bg-(--dlg-hover)"
    >
      <Icon className="size-3.5 shrink-0 text-(--dlg-text-muted)" strokeWidth={1.8} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {checked && (
        <Check className="size-3.5 shrink-0 text-(--color-accent)" strokeWidth={2.4} aria-hidden="true" />
      )}
    </button>
  );
}
