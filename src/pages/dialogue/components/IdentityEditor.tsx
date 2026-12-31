import { Camera, Loader2 } from "lucide-react";
import type { DialogueIdentity } from "../data";

interface IdentityEditorProps {
  identity: DialogueIdentity;
  onChange: (identity: DialogueIdentity) => void;
  hint?: string;
  avatarUrl?: string;
  onSave?: () => void;
  onEditProfile?: () => void;
  saving?: boolean;
  saveDisabled?: boolean;
}

export default function IdentityEditor({
  identity,
  onChange,
  hint,
  avatarUrl,
  onSave,
  onEditProfile,
  saving = false,
  saveDisabled = false,
}: IdentityEditorProps) {
  const updateField = (key: keyof DialogueIdentity, value: string) => {
    onChange({ ...identity, [key]: value });
  };

  return (
    <div className="space-y-4">
      {hint && (
        <div className="text-[10.5px] leading-[1.6] text-(--dlg-text-faint)">
          {hint}
        </div>
      )}

      {onEditProfile && (
        <button
          type="button"
          onClick={onEditProfile}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-(--dlg-border-soft) text-[11.5px] font-medium text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/35 hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <Camera className="size-3.5" />
          编辑头像与资料
        </button>
      )}

      <div>
        <label className="mb-1.5 block text-[11px] font-medium text-(--dlg-text-muted)">
          名字
        </label>
        <input
          value={identity.name}
          onChange={(event) => updateField("name", event.target.value)}
          placeholder="你在故事里的名字"
          className="h-10 w-full rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) px-3.5 text-[13px] text-(--dlg-text) outline-none transition-colors placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/45 focus:bg-(--dlg-panel)"
        />
      </div>

      {/* <div>
        <label className="mb-1.5 block text-[11px] font-medium text-(--dlg-text-muted)">
          头像字
        </label>
        <div className="flex items-center gap-2">
          {avatarUrl && (
            <img
              src={attachUrl(avatarUrl)}
              alt="账号头像"
              className="size-9 shrink-0 rounded-lg object-cover"
            />
          )}
          <input
            value={identity.avatar}
            onChange={(event) =>
              updateField("avatar", event.target.value.slice(0, 1))
            }
            placeholder="一个字"
            maxLength={1}
            className="h-9 min-w-0 flex-1 rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-3 text-[13px] text-(--dlg-text) outline-none transition placeholder:text-(--dlg-text-faint) focus:border-(--dlg-border-strong)"
          />
        </div>
      </div> */}

      <div>
        <label className="mb-1.5 block text-[11px] font-medium text-(--dlg-text-muted)">
          身份描述
        </label>
        <textarea
          value={identity.desc}
          onChange={(event) => updateField("desc", event.target.value)}
          placeholder="你在这个世界里的身份、性格、背景…"
          rows={4}
          className="w-full resize-none rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface) px-3.5 py-2.5 text-[12.5px] leading-[1.7] text-(--dlg-text-mid) outline-none transition-colors placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/45 focus:bg-(--dlg-panel)"
        />
      </div>

      {onSave && (
        <button
          type="button"
          onClick={onSave}
          disabled={saving || saveDisabled}
          className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-(--color-accent) text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving && <Loader2 className="size-3.5 animate-spin" />}
          {saving ? "保存中" : "保存身份"}
        </button>
      )}
    </div>
  );
}
