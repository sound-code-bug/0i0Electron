import { useState } from "react";
import { X } from "lucide-react";
import {
  characters,
  type DialogueCharacter,
  type DialogueCharacterId,
  type DialogueIdentity,
} from "../data";
import { attachUrl } from "@/utils/attach";
import IdentityEditor from "./IdentityEditor";
import { Switch } from "@/components/ui/switch";

interface CharacterIdentitySidebarProps {
  visible: boolean;
  members: DialogueCharacterId[];
  speaking: DialogueCharacterId;
  isStory: boolean;
  sceneProgress: number;
  globalIdentity: DialogueIdentity;
  globalAvatarUrl?: string;
  roleplayCharacter?: DialogueCharacter;
  currentLocalIdentity: DialogueIdentity | null;
  savingGlobalIdentity?: boolean;
  savingLocalIdentity?: boolean;
  canSaveGlobalIdentity?: boolean;
  canSaveLocalIdentity?: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onSpeakingChange: (id: DialogueCharacterId) => void;
  onGlobalIdentityChange: (identity: DialogueIdentity) => void;
  onSaveGlobalIdentity?: () => void;
  onUseLocalIdentity: (enabled: boolean) => void;
  onLocalIdentityChange: (identity: DialogueIdentity) => void;
  onSaveLocalIdentity?: () => void;
  onClose: () => void;
}

export default function CharacterIdentitySidebar({
  visible,
  members,
  speaking,
  isStory,
  sceneProgress,
  globalIdentity,
  globalAvatarUrl,
  roleplayCharacter,
  currentLocalIdentity,
  savingGlobalIdentity,
  savingLocalIdentity,
  canSaveGlobalIdentity = true,
  canSaveLocalIdentity = true,
  onMouseEnter,
  onMouseLeave,
  onSpeakingChange,
  onGlobalIdentityChange,
  onSaveGlobalIdentity,
  onUseLocalIdentity,
  onLocalIdentityChange,
  onSaveLocalIdentity,
  onClose,
}: CharacterIdentitySidebarProps) {
  const [identityTab, setIdentityTab] = useState<"global" | "current">("global");

  return (
    <div
      className={`absolute bottom-0 right-0 top-0 z-40 ${
        visible ? "pointer-events-auto" : "pointer-events-none"
      }`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="pointer-events-auto absolute bottom-0 right-0 top-20 w-3" />

      <aside
        aria-label="角色与用户身份"
        aria-hidden={!visible}
        className={`flex h-full w-[300px] flex-col border-l border-(--dlg-border) bg-(--dlg-panel) backdrop-blur-2xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          visible ? "translate-x-0 opacity-100" : "translate-x-full opacity-0"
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
            {members.map((memberId) => {
              const character =
                roleplayCharacter && members.length === 1
                  ? roleplayCharacter
                  : characters[memberId] || {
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
                  : undefined;
              const isSpeaking = speaking === memberId;
              return (
                <button
                  type="button"
                  key={memberId}
                  onClick={() => onSpeakingChange(memberId)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                    isSpeaking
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

        <div className="scrollbar-hide flex-1 overflow-y-auto">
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
                className={`flex-1 rounded-md py-1.5 text-[11px] transition ${
                  identityTab === "global"
                    ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)"
                }`}
              >
                全局
              </button>
              <button
                type="button"
                onClick={() => setIdentityTab("current")}
                className={`flex-1 rounded-md py-1.5 text-[11px] transition ${
                  identityTab === "current"
                    ? "bg-(--dlg-surface-strong) text-(--dlg-text)"
                    : "text-(--dlg-text-muted) hover:text-(--dlg-text-mid)"
                }`}
              >
                当前会话
              </button>
            </div>

            {identityTab === "global" ? (
              <IdentityEditor
                identity={globalIdentity}
                onChange={onGlobalIdentityChange}
                avatarUrl={globalAvatarUrl}
                hint="保存后同步到账号资料，所有会话默认使用"
                onSave={onSaveGlobalIdentity}
                saving={savingGlobalIdentity}
                saveDisabled={!canSaveGlobalIdentity}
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
                    checked={Boolean(currentLocalIdentity)}
                    onCheckedChange={onUseLocalIdentity}
                    aria-label="使用独立身份"
                  />
                </div>

                {currentLocalIdentity ? (
                  <IdentityEditor
                    identity={currentLocalIdentity}
                    onChange={onLocalIdentityChange}
                    hint="只影响当前会话"
                    onSave={onSaveLocalIdentity}
                    saving={savingLocalIdentity}
                    saveDisabled={!canSaveLocalIdentity}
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
              {!currentLocalIdentity && globalAvatarUrl ? (
                <img
                  src={attachUrl(globalAvatarUrl)}
                  alt="当前用户头像"
                  className="size-9 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex size-9 items-center justify-center rounded-full bg-(--dlg-surface-strong) text-sm text-(--dlg-text-mid)">
                  {currentLocalIdentity?.avatar ||
                    globalIdentity.avatar ||
                    globalIdentity.name?.[0] ||
                    "?"}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[12px] text-(--dlg-text)">
                  {currentLocalIdentity?.name || globalIdentity.name || "未命名"}
                </div>
                <div className="truncate text-[10px] text-(--dlg-text-muted)">
                  {currentLocalIdentity ? "来自当前会话" : "来自全局"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
