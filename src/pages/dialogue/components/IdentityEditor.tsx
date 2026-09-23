import { Camera, Loader2 } from "lucide-react";
import { attachUrl } from "@/utils/attach";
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
        <div className="text-[10px] tracking-wide text-(--dlg-text-faint)">
          {hint}
        </div>
      )}

      {onEditProfile && (
        <button
          type="button"
          onClick={onEditProfile}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-(--dlg-border) bg-(--dlg-surface) text-[12px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <Camera className="size-3.5" />
          编辑头像与资料
        </button>
      )}

      <div>
        <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-(--dlg-text-muted)">
          名字
        </label>
        <input
          value={identity.name}
          onChange={(event) => updateField("name", event.target.value)}
          placeholder="你在故事里的名字"
          className="h-9 w-full rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-3 text-[13px] text-(--dlg-text) outline-none transition placeholder:text-(--dlg-text-faint) focus:border-(--dlg-border-strong)"
        />
      </div>

      {/* <div>
        <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-(--dlg-text-muted)">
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
        <label className="mb-1.5 block text-[10px] uppercase tracking-wider text-(--dlg-text-muted)">
          身份描述
        </label>
        <textarea
          value={identity.desc}
          onChange={(event) => updateField("desc", event.target.value)}
          placeholder="你在这个世界里的身份、性格、背景…"
          rows={4}
          className="w-full resize-none rounded-lg border border-(--dlg-border) bg-(--dlg-surface) px-3 py-2 text-[12px] leading-relaxed text-(--dlg-text-mid) outline-none transition placeholder:text-(--dlg-text-faint) focus:border-(--dlg-border-strong)"
        />
      </div>

      {onSave && (
        <button
          type="button"
          onClick={onSave}
          disabled={saving || saveDisabled}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--color-accent) text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving && <Loader2 className="size-3.5 animate-spin" />}
          {saving ? "保存中" : "保存身份"}
        </button>
      )}
    </div>
  );
}
