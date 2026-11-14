import { useState } from "react";
import { PanelLeft, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { attachUrl } from "@/utils/attach";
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
  onSelectConversation,
  onCreateConversation,
  onToggleLeft,
  onToggleRight,
  onToggleBrowser,
}: DialogueHeaderProps) {
  const [agentHovered, setAgentHovered] = useState(false);
  // 睡了就只报睡；醒着时把“她此刻在做什么”作为随机生活场景显示。
  const fullLifeScene = (persona?.sceneText || persona?.sceneNote || "").trim();
  const richLifeScene =
    fullLifeScene.length > 30
      ? `${fullLifeScene.slice(0, 30)}…`
      : fullLifeScene;
  const lifeScene =
    persona?.availability === "asleep"
      ? "睡着了"
      : richLifeScene
        ? richLifeScene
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

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-(--dlg-border) bg-(--dlg-bg)/78 px-2 backdrop-blur-xl sm:px-3">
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
              className="mt-0.5 truncate text-[10px] leading-3.5 text-(--dlg-text-muted)"
            >
              {personaText}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <DialogueIconButton
          icon={PanelRightOpen}
          label={browserOpen ? "收起侧边浏览器" : "展开侧边浏览器"}
          active={browserOpen}
          onClick={onToggleBrowser}
          size="md"
        />

        <div
          className="relative"
          onMouseEnter={() => {
            if (!rightOpen) setAgentHovered(true);
          }}
          onMouseLeave={() => setAgentHovered(false)}
        >
          <button
            type="button"
            aria-label={rightOpen ? "收起角色信息面板" : "展开角色信息面板"}
            aria-pressed={rightOpen}
            title={rightOpen ? "收起角色信息面板" : "展开角色信息面板"}
            onClick={onToggleRight}
            className={cn(
              "relative grid size-8 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full border text-[11px] transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/35",
              rightOpen
                ? "border-(--color-accent)/55 text-(--dlg-text) ring-2 ring-(--color-accent)/18"
                : "border-(--dlg-border) text-(--dlg-text-muted) hover:border-(--color-accent)/45 hover:text-(--dlg-text)",
            )}
            style={
              !avatarUrl && conversationDisplay
                ? {
                    color: conversationDisplay.color,
                    background: `color-mix(in srgb, ${conversationDisplay.color} 14%, transparent)`,
                  }
                : undefined
            }
          >
            {avatarUrl ? (
              <img
                src={attachUrl(avatarUrl)}
                alt={roleplayCharacter?.name ?? "角色头像"}
                className="size-full rounded-full object-cover"
              />
            ) : (
              avatarText
            )}
          </button>

          {!rightOpen && agentHovered && conversation && (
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
        </div>
      </div>
    </header>
  );
}
