import { useEffect, useRef, useState } from "react";
import { Heart, Sparkles, X } from "lucide-react";
import {
  characters,
  type DialogueCharacter,
  type DialogueCharacterId,
} from "../data";
import { attachUrl } from "@/utils/attach";
import IdentityEditor from "./IdentityEditor";
import { Switch } from "@/components/ui/switch";
import { message } from "@/components/ui/message";
import EditProfileModal from "@/components/settings/components/EditProfileModal";
import { useDialogueIdentity } from "../contexts/DialogueIdentityContext";
import { useDialogueCharactersContext } from "../contexts/DialogueCharactersContext";
import { useAuthStore } from "@/stores/authStore";
import type { DialoguePersonaState } from "@/services/api/client-chat";
import AgentSystemPermissions from "./AgentSystemPermissions";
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
  /** 顶栏图标点进来时请求的页签 */
  requestedTab?: PanelTab;
  requestedTabNonce?: number;
  /** 当前会话 uuid，用于读取"她在做什么" */
  conversationUuid?: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onSpeakingChange: (id: DialogueCharacterId) => void;
  onClose: () => void;
}

type PanelTab = "config" | "user" | "doing";

const PANEL_TABS: Array<{ key: PanelTab; label: string }> = [
  { key: "config", label: "功能配置" },
  { key: "user", label: "用户配置" },
  { key: "doing", label: "她在做什么" },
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
  requestedTab,
  requestedTabNonce,
  conversationUuid,
  onMouseEnter,
  onMouseLeave,
  onSpeakingChange,
  onClose,
}: CharacterIdentitySidebarProps) {
  const [identityTab, setIdentityTab] = useState<"global" | "current">(
    "global",
  );
  const [panelTab, setPanelTab] = useState<PanelTab>("user");

  // 顶栏图标点进来时切到指定页签（首次挂载不切，否则一打开就跳到功能配置）
  const firstTabRequest = useRef(true);
  useEffect(() => {
    if (firstTabRequest.current) {
      firstTabRequest.current = false;
      return;
    }
    if (requestedTab) setPanelTab(requestedTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTabNonce]);
  const [profileEditing, setProfileEditing] = useState(false);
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
  const activeAgentId = Number(agentId ?? speaking);

  return (
    <div
      className={`absolute bottom-0 right-0 top-0 z-40 ${visible ? "pointer-events-auto" : "pointer-events-none"
        }`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="pointer-events-auto absolute bottom-0 right-0 top-20 w-3" />

      <aside
        aria-label="角色与用户身份"
        aria-hidden={!visible}
        className={`flex h-full w-[300px] flex-col overflow-y-auto overscroll-contain border-l border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${visible ? "translate-x-0 opacity-100" : "translate-x-full opacity-0"
          }`}
      >
        <div className="border-b border-(--dlg-border-soft) p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-[0.2em] text-(--dlg-text-muted)">
              {isStory ? "剧情角色" : "角色"}
            </span>
            <button
              type="button"
              aria-label="关闭角色窗口"
              className="grid size-7 place-items-center rounded-lg text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
              onClick={onClose}
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {isStory && (
              <div
                className="flex w-full items-center gap-3 rounded-xl border p-2.5 text-left"
                style={{
                  background: "#5B8DEF14",
                  borderColor: "#5B8DEF50",
                }}
              >
                <div
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm"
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
                      className="size-full rounded-full object-cover"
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
                <span
                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px]"
                  style={{
                    background: "#5B8DEF30",
                    color: "#5B8DEF",
                  }}
                >
                  你
                </span>
              </div>
            )}
            {members.map((memberId) => {
              const character =
                roleplayCharacter && members.length === 1
                  ? roleplayCharacter
                  : loadedCharacters[memberId] ||
                  characters[memberId] || {
                    id: memberId,
                    name: "角色",
                    avatar: "角",
                    color: "#64748B",
                    tagline: "",
                    status: "",
                    emotion: "",
                  };
              const characterAvatarUrl =
                roleplayCharacter && members.length === 1
                  ? roleplayCharacter.avatarUrl
                  : character.avatarUrl;
              const isSpeaking = speaking === memberId;
              return (
                <button
                  type="button"
                  key={memberId}
                  onClick={() => onSpeakingChange(memberId)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${isSpeaking
                    ? "bg-(--dlg-surface)"
                    : "bg-transparent hover:bg-(--dlg-surface)"
                    }`}
                  style={{
                    borderColor: isSpeaking
                      ? `${character.color}50`
                      : "var(--dlg-border-soft)",
                  }}
                >
                  <div
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm"
                    style={{
                      background: `${character.color}30`,
                      border: `1px solid ${character.color}50`,
                      color: character.color,
                    }}
                  >
                    {characterAvatarUrl ? (
                      <img
                        src={attachUrl(characterAvatarUrl)}
                        alt={character.name}
                        className="size-full rounded-full object-cover"
                      />
                    ) : (
                      character.avatar
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] text-(--dlg-text)">
                      {character.name}
                    </div>
                    <div className="truncate text-[10px] text-(--dlg-text-muted)">
                      {character.tagline}
                    </div>
                  </div>
                  {isSpeaking && (
                    <span
                      className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px]"
                      style={{
                        background: `${character.color}30`,
                        color: character.color,
                      }}
                    >
                      说话中
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div>
            {personaState && (
              <div className="mt-4 rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-(--dlg-text)">
                    <Sparkles className="size-3.5 text-(--color-accent)" />
                    关系记忆
                  </div>
                  <span className="text-[9px] text-(--dlg-text-faint)">
                    记忆库 · {personaState.version > 0
                      ? `v${personaState.version}`
                      : '初始状态'}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px]">
                  <span className="rounded-full bg-(--color-accent)/10 px-2 py-0.5 text-(--color-accent)">
                    {personaState.stage}
                  </span>
                  <span className="text-(--dlg-text-muted)">
                    心情 · {personaState.mood}
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {[
                    ["熟悉度", personaState.familiarity],
                    ["信任度", personaState.trust],
                  ].map(([label, value]) => (
                    <div key={String(label)}>
                      <div className="mb-1 flex items-center justify-between text-[9px] text-(--dlg-text-muted)">
                        <span>{label}</span>
                        <span>{value}%</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-(--dlg-surface-strong)">
                        <div
                          className="h-full rounded-full bg-(--color-accent)"
                          style={{ width: `${Math.max(0, Math.min(100, Number(value)))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {personaState.recent_reflection && (
                  <div className="mt-3 flex gap-1.5 text-[10px] leading-relaxed text-(--dlg-text-muted)">
                    <Heart className="mt-0.5 size-3 shrink-0 text-(--color-accent)/70" />
                    <span>{personaState.recent_reflection}</span>
                  </div>
                )}
                {personaState.traits.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {personaState.traits.map((trait) => (
                      <span
                        key={trait}
                        className="rounded-full bg-(--dlg-surface-strong) px-1.5 py-0.5 text-[9px] text-(--dlg-text-muted)"
                      >
                        {trait}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {Number.isFinite(activeAgentId) && activeAgentId > 0 && (
              <div className="mt-4">
                {/* 三个页签放在关系记忆下面：先看关系，再决定改什么 */}
                <div className="mb-3 flex rounded-lg bg-(--dlg-surface) p-0.5">
                  {PANEL_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setPanelTab(tab.key)}
                      className={`flex-1 rounded-md py-1.5 text-[11px] transition ${
                        panelTab === tab.key
                          ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                          : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {panelTab === "config" && (
                  <FeatureConfigPanel
                    lifeEnabled={lifeEnabled}
                    onToggleLife={onToggleLife}
                  />
                )}
                {panelTab === "config" && (
                  <AgentSystemPermissions agentId={activeAgentId} />
                )}
              </div>
            )}

            {isStory && (
              <div className="mt-4 border-t border-(--dlg-border-soft) pt-4">
                <div className="mb-1.5 flex items-center justify-between text-[10px] text-(--dlg-text-muted)">
                  <span>剧情进度</span>
                  <span>{sceneProgress}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-(--dlg-surface)">
                  <div
                    className="h-full rounded-full bg-(--color-accent)"
                    style={{ width: `${sceneProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {panelTab === "user" && (
        <div>
          <div className="border-b border-(--dlg-border-soft) p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-[0.2em] text-(--dlg-text-muted)">
                用户身份
              </span>
            </div>

            <div className="mb-4 flex rounded-lg bg-(--dlg-surface) p-0.5">
              <button
                type="button"
                onClick={() => setIdentityTab("global")}
                className={`flex-1 rounded-md py-1.5 text-[11px] transition ${identityTab === "global"
                  ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                  : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)"
                  }`}
              >
                全局
              </button>
              <button
                type="button"
                onClick={() => setIdentityTab("current")}
                className={`flex-1 rounded-md py-1.5 text-[11px] transition ${identityTab === "current"
                  ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                  : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)"
                  }`}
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
                <div className="mb-3 flex items-center justify-between rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) p-3">
                  <div>
                    <div className="text-[12px] text-(--dlg-text-mid)">
                      使用独立身份
                    </div>
                    <div className="mt-0.5 text-[10px] text-(--dlg-text-muted)">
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
                  <div className="rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) p-3 text-[11px] leading-relaxed text-(--dlg-text-muted)">
                    正在使用
                    <b className="text-(--dlg-text-mid)">全局身份</b>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="p-4">
            <div className="mb-2 text-[10px] uppercase tracking-wider text-(--dlg-text-faint)">
              当前生效
            </div>
            <div className="flex items-center gap-3">
              {!identity.currentLocalIdentity && identity.globalAvatarUrl ? (
                <img
                  src={attachUrl(identity.globalAvatarUrl)}
                  alt="当前用户头像"
                  className="size-9 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex size-9 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-sm text-(--dlg-text-mid)">
                  {identity.currentLocalIdentity?.avatar ||
                    identity.globalIdentity.avatar ||
                    identity.globalIdentity.name?.[0] ||
                    "?"}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[12px] text-(--dlg-text)">
                  {identity.currentLocalIdentity?.name ||
                    identity.globalIdentity.name ||
                    "未命名"}
                </div>
                <div className="truncate text-[10px] text-(--dlg-text-muted)">
                  {identity.currentLocalIdentity ? "来自当前会话" : "来自全局"}
                </div>
              </div>
            </div>
          </div>
        </div>
        )}

        {panelTab === "doing" && (
          <LifeActivityPanel
            agentId={activeAgentId}
            uuid={conversationUuid}
            enabled={lifeEnabled}
          />
        )}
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
