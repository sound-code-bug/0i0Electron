import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookHeart,
  Heart,
  IdCard,
  PersonStanding,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  characters,
  type DialogueCharacter,
  type DialogueCharacterId,
} from "../data";
import { attachUrl } from "@/utils/attach";
import { uploadClientImage } from "@/services/api/client-upload";
import {
  clearAvatarPreference,
  saveAvatarPreference,
} from "@/services/avatar-tools";
import IdentityEditor from "./IdentityEditor";
import { Switch } from "@/components/ui/switch";
import { message } from "@/components/ui/message";
import EditProfileModal from "@/components/settings/components/EditProfileModal";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import { useAuthStore } from "@/stores/authStore";
import type { DialoguePersonaState } from "@/services/api/client-chat";
import BodyProfileCard from "./BodyProfileCard";
import FeatureConfigPanel from "./FeatureConfigPanel";
import LifeActivityPanel from "./LifeActivityPanel";

interface CharacterIdentitySidebarProps {
  visible: boolean;
  members: DialogueCharacterId[];
  speaking: DialogueCharacterId;
  isStory: boolean;
  sceneProgress: number;
  agentId?: number;
  roleplayCharacter?: DialogueCharacter;
  personaState?: DialoguePersonaState;
  /** 虚拟生命开关 */
  lifeEnabled: boolean;
  onToggleLife: () => void;
  /** 虚拟生命的电脑访问总开关 */
  computerAwarenessEnabled: boolean;
  onToggleComputerAwareness: () => void;
  /** 顶栏图标点进来时请求的页签 */
  requestedTab?: PanelTab;
  requestedTabNonce?: number;
  /** 当前会话 uuid，用于读取"她在做什么" */
  conversationUuid?: string;
  /** 打开完整记忆库 */
  onOpenMemory?: () => void;
  onSpeakingChange: (id: DialogueCharacterId) => void;
  onClose: () => void;
}

type PanelTab = "config" | "user" | "doing";

/** 面板图标 tab：一次只显示一个分区 */
type PanelSection = "memory" | "body" | "config" | "identity";

const PANEL_SECTIONS: Array<{
  key: PanelSection;
  label: string;
  icon: typeof Sparkles;
}> = [
  { key: "memory", label: "关系记忆", icon: BookHeart },
  { key: "body", label: "体型设定", icon: PersonStanding },
  { key: "config", label: "功能配置", icon: Settings2 },
  { key: "identity", label: "用户身份", icon: IdCard },
];

const PANEL_TABS: Array<{ key: PanelTab; label: string }> = [
  { key: "config", label: "功能开关" },
  { key: "doing", label: "她在做什么" },
];

const STORY_PANEL_TABS: Array<{ key: PanelTab; label: string }> = [
  { key: "config", label: "功能开关" },
  { key: "doing", label: "角色动态" },
];

export default function CharacterIdentitySidebar({
  visible,
  members,
  speaking,
  isStory,
  sceneProgress,
  agentId,
  roleplayCharacter,
  personaState,
  lifeEnabled,
  onToggleLife,
  computerAwarenessEnabled,
  onToggleComputerAwareness,
  requestedTab,
  requestedTabNonce,
  conversationUuid,
  onOpenMemory,
  onSpeakingChange,
  onClose,
}: CharacterIdentitySidebarProps) {
  const [identityTab, setIdentityTab] = useState<"global" | "current">(
    "global",
  );
  const [panelTab, setPanelTab] = useState<PanelTab>("config");
  const [panelSection, setPanelSection] = useState<PanelSection>("memory");

  // 顶栏图标点进来时切到指定页签；nonce 不变说明只是首次挂载，不切页签。
  const lastTabRequest = useRef(requestedTabNonce ?? 0);
  useEffect(() => {
    if (lastTabRequest.current === requestedTabNonce) return;
    lastTabRequest.current = requestedTabNonce ?? 0;
    if (requestedTab) {
      setPanelTab(requestedTab);
      // 顶栏图标请求的页签映射到图标 tab 分区
      setPanelSection(requestedTab === "user" ? "identity" : "config");
    }
  }, [requestedTab, requestedTabNonce]);
  const activeAgentId = Number(agentId ?? speaking);
  const [profileEditing, setProfileEditing] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement | null>(null);

  // 手动换头像：上传图片后保存为当前用户的专属覆盖，
  // 不改服务器默认头像；保存后广播事件刷新列表/气泡/角色卡。
  const handleAvatarFile = async (file: File | undefined) => {
    if (!file || !activeAgentId || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const uploaded = await uploadClientImage(file);
      const path = uploaded.data?.path?.trim();
      if (!path) throw new Error("上传未返回图片路径");
      await saveAvatarPreference(activeAgentId, path, "upload");
      message.success("专属头像已保存，服务器默认头像未改变");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "换头像失败",
      );
    } finally {
      setAvatarBusy(false);
      if (avatarFileRef.current) avatarFileRef.current.value = "";
    }
  };

  const handleAvatarReset = async () => {
    if (!activeAgentId || avatarBusy) return;
    setAvatarBusy(true);
    try {
      await clearAvatarPreference(activeAgentId);
      message.success("已恢复服务器默认头像");
    } catch (error) {
      message.error(
        error instanceof Error ? error.message : "恢复默认头像失败",
      );
    } finally {
      setAvatarBusy(false);
    }
  };
  const identity = useDialogueIdentity();
  const { byId: loadedCharacters } = useDialogueCharactersContext();
  const authUserInfo = useAuthStore((state) => state.userInfo);
  const userIdentity = identity.effectiveIdentity;
  const userName = userIdentity.name.trim() || "用户";
  const userAvatar =
    userIdentity.avatar.trim() || Array.from(userName)[0] || "你";
  const userAvatarUrl = identity.currentLocalIdentity
    ? ""
    : identity.globalAvatarUrl;
    const panelTabs = isStory ? STORY_PANEL_TABS : PANEL_TABS;

  return (
    <div
      className={`absolute bottom-0 right-0 top-0 z-40 ${
        visible ? "pointer-events-auto" : "pointer-events-none"
      }`}
    >
      <aside
        aria-label="角色与用户身份"
        aria-hidden={!visible}
        className={`dialogue-panel flex h-full w-[var(--dlg-right-w)] flex-col overflow-hidden border-l border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          visible
            ? "visible translate-x-0 opacity-100"
            : "invisible translate-x-full opacity-0"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-(--dlg-border-soft) px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-(--dlg-text)">
              {isStory ? "剧情角色" : "角色"}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭角色窗口"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
            onClick={onClose}
          >
            <X className="size-3.5" strokeWidth={1.8} />
          </button>
        </div>

          <div className="scrollbar-none max-h-[46%] shrink-0 overflow-y-auto overscroll-contain border-b border-(--dlg-border-soft) px-5 pb-4 pt-5">
            <div className="space-y-2">
            {isStory && (
              <div
                className="flex w-full items-center gap-3 px-1 py-1 text-left"
              >
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg text-sm"
                  style={{
                    background: "#5B8DEF30",
                    border: "1px solid #5B8DEF50",
                    color: "#5B8DEF",
                  }}
                >
                  {userAvatarUrl ? (
                    <img
                      src={attachUrl(userAvatarUrl)}
                      alt={userName}
                      className="size-full rounded-lg object-cover"
                    />
                  ) : (
                    userAvatar
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-(--dlg-text)">
                    {userName}
                  </div>
                  <div className="truncate text-[10px] text-(--dlg-text-muted)">
                    {userIdentity.desc.trim() || "当前剧情身份"}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-(--dlg-text-muted)">
                  你
                </span>
              </div>
            )}
            {members.map((memberId) => {
              // 会话里的成员 id 是 "agent-1077" 这种带前缀的写法，
              // 角色详情按数字 id 缓存，两种都要能命中。
              const numericMemberId = String(memberId).replace(/^agent-/i, "");
              const resolvedCharacter =
                loadedCharacters[memberId] ||
                loadedCharacters[numericMemberId] ||
                characters[memberId] ||
                characters[numericMemberId];
              const character =
                resolvedCharacter ||
                roleplayCharacter || {
                  id: memberId,
                  name: "角色",
                  avatar: "角",
                  color: "#64748B",
                  tagline: "",
                  status: "",
                  emotion: "",
                };
              // 卡片第二行写角色简介；拿不到简介时退回 tagline，
              // 但 tagline 常常就是名字本身（会话标题兜底），那样宁可不显示。
              const intro =
                character.description?.trim() ||
                (character.tagline && character.tagline !== character.name
                  ? character.tagline.trim()
                  : "");
              // 头像优先级统一：当前会话生效头像（专属覆盖优先）
              // > 角色详情缓存（服务器默认）。专属覆盖变化后
              // roleplayCharacter 先更新，这里不能被旧缓存盖掉。
              const characterAvatarUrl =
                roleplayCharacter?.avatarUrl ||
                resolvedCharacter?.avatarUrl ||
                character.avatarUrl;
              const isSpeaking = speaking === memberId;
              return (
                <button
                  type="button"
                  key={memberId}
                  onClick={() => onSpeakingChange(memberId)}
                  className={cn(
                    "flex w-full transition-colors duration-150",
                    isSpeaking
                      ? "cursor-default flex-col items-center px-2 pb-1 pt-2 text-center"
                      : "items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-(--dlg-hover)",
                  )}
                >
                  <div
                    className={cn(
                      "flex shrink-0 items-center justify-center overflow-hidden rounded-lg",
                      isSpeaking ? "size-24 text-2xl" : "size-9 text-sm",
                    )}
                    style={{
                      background: `color-mix(in srgb, ${character.color} 18%, transparent)`,
                      border: `1px solid color-mix(in srgb, ${character.color} 38%, transparent)`,
                      color: character.color,
                    }}
                  >
                    {characterAvatarUrl ? (
                      <img
                        src={attachUrl(characterAvatarUrl)}
                        alt={character.name}
                        className="size-full rounded-lg object-cover"
                      />
                    ) : (
                      character.avatar
                    )}
                  </div>
                  <div
                    className={cn(
                      "min-w-0",
                      isSpeaking ? "mt-3 w-full" : "flex-1",
                    )}
                  >
                    <div
                      className={cn(
                        "truncate text-(--dlg-text)",
                        isSpeaking
                          ? "text-[16px] font-semibold leading-snug"
                          : "text-[12px]",
                      )}
                    >
                      {character.name}
                    </div>
                    {isSpeaking && (
                      <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px] text-(--dlg-text-muted)">
                        <span className="size-1.5 rounded-full bg-(--color-accent)" />
                        说话中
                        {personaState
                          ? ` · ${personaState.stage} · 心情 ${personaState.mood}`
                          : ""}
                      </p>
                    )}
                    {intro ? (
                      <p
                        className={cn(
                          "break-words leading-[1.55] text-(--dlg-text-muted)",
                          isSpeaking
                            ? "mx-auto mt-2 line-clamp-3 max-w-[220px] text-[11.5px]"
                            : "mt-0.5 line-clamp-2 text-[10px] leading-[1.45]",
                        )}
                        title={intro}
                      >
                        {intro}
                      </p>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 border-b border-(--dlg-border-soft) px-5 py-3">
          <div
            className="flex h-11 items-stretch rounded-full bg-(--dlg-surface) p-1"
            role="tablist"
            aria-label="角色面板分区"
          >
            {PANEL_SECTIONS.map((section, index) => {
              const SectionIcon = section.icon;
              const selected = panelSection === section.key;
              const prevSelected =
                index > 0 && PANEL_SECTIONS[index - 1].key === panelSection;
              return (
                <button
                  key={section.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={section.label}
                  title={section.label}
                  onClick={() => {
                    setPanelSection(section.key);
                    // 内层停在「用户配置」时内容在身份分区，回到配置分区要落到功能配置，避免空白
                    if (section.key === "config" && panelTab === "user")
                      setPanelTab("config");
                  }}
                  className={cn(
                    "relative flex flex-1 cursor-pointer items-center justify-center rounded-full transition-colors duration-150",
                    selected
                      ? "bg-(--dlg-panel) text-(--color-accent) shadow-[0_1px_3px_rgba(15,23,42,0.14)]"
                      : "text-(--dlg-text-muted) hover:text-(--dlg-text)",
                  )}
                >
                  {index > 0 && !selected && !prevSelected ? (
                    <span className="absolute left-0 top-1/2 h-4 w-px -translate-y-1/2 bg-(--dlg-border)" />
                  ) : null}
                  <SectionIcon className="size-5" strokeWidth={1.8} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {panelSection === "memory" && (
            <div className="p-5">
            {members.length === 0 &&
              !(Number.isFinite(activeAgentId) && activeAgentId > 0) && (
                <p className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
                  选择左侧会话后，这里会显示角色关系与功能配置。
                </p>
              )}

            {personaState &&
              (members.length > 0 ||
                (Number.isFinite(activeAgentId) && activeAgentId > 0)) && (
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[0.01em] text-(--dlg-text)">
                    <Sparkles className="size-3.5 text-(--color-accent)" />
                    关系记忆
                  </div>
                </div>
                {personaState.scene && (
                <dl className="mt-4 space-y-2 text-[12px] leading-[1.6]">
                  {personaState.scene && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="shrink-0 text-[11px] font-medium text-(--dlg-text-muted)">场景</dt>
                      <dd className="min-w-0 break-words text-right text-(--dlg-text-mid)">{personaState.scene}</dd>
                    </div>
                  )}
                </dl>
                )}
                <div className="mt-5 space-y-4 border-t border-(--dlg-border-soft) pt-4">
                  {[
                    ["熟悉度", personaState.familiarity],
                    ["信任度", personaState.trust],
                  ].map(([label, value]) => (
                    <div key={String(label)}>
                      <div className="mb-2 flex items-baseline justify-between text-[11.5px]">
                        <span className="font-medium text-(--dlg-text-muted)">{label}</span>
                        <span className="font-medium tabular-nums text-(--dlg-text-mid)">
                          {Number(value) > 0 && Number(value) < 10
                            ? Number(value).toFixed(1)
                            : Math.round(Number(value))}
                          %
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-(--dlg-surface-strong)">
                        <div
                          className="h-full rounded-full bg-(--color-accent) transition-[width] duration-500"
                          style={{
                            // 0.8% 这种早期增量按比例画出来等于看不见，
                            // 非零一律给 3% 的最小可见宽度。
                            width: `${Number(value) > 0
                              ? Math.max(3, Math.min(100, Number(value)))
                              : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {personaState.recent_reflection && (
                  <div className="mt-5 flex gap-2.5 border-l-2 border-(--color-accent)/35 py-0.5 pl-3 text-[12px] leading-[1.75] text-(--dlg-text-mid)">
                    <Heart className="mt-1 size-3 shrink-0 text-(--color-accent)/70" />
                    <span className="min-w-0 flex-1 break-words">
                      {personaState.recent_reflection}
                    </span>
                  </div>
                )}
                {personaState.traits.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {personaState.traits.map((trait) => (
                      <li
                        key={trait}
                        className="flex gap-2.5 text-[12px] leading-[1.65] text-(--dlg-text-muted) before:mt-[9px] before:size-1 before:shrink-0 before:rounded-full before:bg-(--color-accent)/55 before:content-['']"
                      >
                        {trait}
                      </li>
                    ))}
                  </ul>
                )}
                {onOpenMemory && (
                  <button
                    type="button"
                    onClick={onOpenMemory}
                    className="mt-5 flex h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-full border border-(--dlg-border-soft) text-[11.5px] font-medium text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/35 hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
                  >
                    查看完整记忆
                    <ArrowUpRight className="size-3" strokeWidth={1.8} />
                  </button>
                )}
              </div>
            )}
              {!personaState &&
                (members.length > 0 ||
                  (Number.isFinite(activeAgentId) && activeAgentId > 0)) && (
              <p className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
                暂无关系记忆，聊起来之后这里会慢慢积累。
              </p>
                )}
            {isStory && (
              <div className="mt-5 border-t border-(--dlg-border-soft) pt-4">
                <div className="mb-2 flex items-baseline justify-between text-[11.5px] text-(--dlg-text-muted)">
                  <span>剧情进度</span>
                  <span>{sceneProgress}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-(--dlg-surface-strong)">
                  <div
                    className="h-full rounded-full bg-(--color-accent) transition-[width] duration-500"
                    style={{ width: `${sceneProgress}%` }}
                  />
                </div>
              </div>
            )}
            </div>
          )}

          {panelSection === "body" && (
            <div className="p-5">
            {Number.isFinite(activeAgentId) && activeAgentId > 0 && (
              <BodyProfileCard agentId={activeAgentId} />
            )}
              {!(Number.isFinite(activeAgentId) && activeAgentId > 0) && (
              <p className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
                选择左侧会话后，这里会显示体型设定。
              </p>
              )}
            </div>
          )}

          {panelSection === "config" && (
            <div className="p-5">
            {Number.isFinite(activeAgentId) && activeAgentId > 0 && (
              <div>
                {/* 配置分区内部页签：功能配置 / 用户配置 / 她在做什么 */}
                <div
                  className="mb-4 flex h-9 items-stretch rounded-full bg-(--dlg-surface) p-1"
                  role="tablist"
                  aria-label="角色面板页签"
                >
                  {panelTabs.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={panelTab === tab.key}
                      onClick={() => {
                        setPanelTab(tab.key);
                        // 用户配置就是用户身份分区，跳过去显示
                        if (tab.key === "user") setPanelSection("identity");
                      }}
                      className={cn(
                        "flex-1 cursor-pointer rounded-full text-[11.5px] transition-colors duration-150",
                        panelTab === tab.key
                          ? "bg-(--dlg-panel) font-medium text-(--color-accent) shadow-[0_1px_3px_rgba(15,23,42,0.14)]"
                          : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {panelTab === "config" && (
                  <FeatureConfigPanel
                    lifeEnabled={lifeEnabled}
                    onToggleLife={onToggleLife}
                    computerAwarenessEnabled={computerAwarenessEnabled}
                    onToggleComputerAwareness={onToggleComputerAwareness}
                  />
                )}
              </div>
            )}
              {!(Number.isFinite(activeAgentId) && activeAgentId > 0) &&
                panelTab !== "doing" && (
              <p className="rounded-2xl border border-dashed border-(--dlg-border) px-4 py-6 text-center text-[11px] leading-[1.7] text-(--dlg-text-muted)">
                选择左侧会话后，这里会显示功能配置。
              </p>
                )}
            </div>
          )}
          {panelSection === "config" && panelTab === "doing" && (
            <LifeActivityPanel
              agentId={activeAgentId}
              uuid={conversationUuid}
              enabled={lifeEnabled}
            />
          )}

          {panelSection === "identity" && (
        <div>
          <div className="border-b border-(--dlg-border-soft) p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold tracking-[0.01em] text-(--dlg-text)">
                用户身份
              </span>
            </div>

            <div
              className="mb-4 flex h-9 items-stretch rounded-full bg-(--dlg-surface) p-1"
              role="tablist"
              aria-label="用户身份作用范围"
            >
              <button
                type="button"
                role="tab"
                aria-selected={identityTab === "global"}
                onClick={() => setIdentityTab("global")}
                className={cn(
                  "flex-1 cursor-pointer rounded-full text-[11.5px] transition-colors duration-150",
                  identityTab === "global"
                    ? "bg-(--dlg-panel) font-medium text-(--color-accent) shadow-[0_1px_3px_rgba(15,23,42,0.14)]"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)",
                )}
              >
                全局
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={identityTab === "current"}
                onClick={() => setIdentityTab("current")}
                className={cn(
                  "flex-1 cursor-pointer rounded-full text-[11.5px] transition-colors duration-150",
                  identityTab === "current"
                    ? "bg-(--dlg-panel) font-medium text-(--color-accent) shadow-[0_1px_3px_rgba(15,23,42,0.14)]"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)",
                )}
              >
                当前会话
              </button>
            </div>

            {identityTab === "global" ? (
              <IdentityEditor
                identity={identity.globalIdentity}
                onChange={identity.setGlobalIdentity}
                avatarUrl={identity.globalAvatarUrl}
                hint="保存后同步到账号资料，所有会话默认使用"
                onSave={() => void identity.saveGlobalIdentity()}
                onEditProfile={
                  authUserInfo ? () => setProfileEditing(true) : undefined
                }
                saving={identity.savingGlobalIdentity}
                saveDisabled={!identity.canSaveGlobalIdentity}
              />
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between gap-3 py-1">
                  <div>
                    <div className="text-[12.5px] font-medium text-(--dlg-text)">
                      使用独立身份
                    </div>
                    <div className="mt-0.5 text-[10.5px] leading-[1.6] text-(--dlg-text-muted)">
                      仅当前会话
                    </div>
                  </div>
                  <Switch
                    checked={Boolean(identity.currentLocalIdentity)}
                    onCheckedChange={(enabled) =>
                      void identity.setLocalIdentityEnabled(enabled)
                    }
                    aria-label="使用独立身份"
                  />
                </div>

                {identity.currentLocalIdentity ? (
                  <IdentityEditor
                    identity={identity.currentLocalIdentity}
                    onChange={identity.setLocalIdentity}
                    hint="只影响当前会话"
                    onSave={() => void identity.saveLocalIdentity()}
                    saving={identity.savingLocalIdentity}
                    saveDisabled={!identity.canSaveLocalIdentity}
                  />
                ) : (
                  <div className="border-l-2 border-(--color-accent)/35 py-0.5 pl-3 text-[11.5px] leading-[1.7] text-(--dlg-text-muted)">
                    正在使用
                    <b className="text-(--dlg-text-mid)">全局身份</b>
                  </div>
                )}
              </>
            )}
          </div>

        </div>
          )}
        </div>
      </aside>
      {profileEditing && authUserInfo && (
        <EditProfileModal
          user={authUserInfo}
          onClose={() => setProfileEditing(false)}
          onSuccess={() => setProfileEditing(false)}
          notify={(text, type) => {
            if (type === "error") {
              message.error(text);
            } else {
              message.success(text);
            }
          }}
        />
      )}
    </div>
  );
}
