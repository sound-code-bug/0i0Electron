import { useEffect, useRef, useState } from "react";
import { ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import {
  BODY_FIELD_LABELS,
  BODY_FIELD_PLACEHOLDERS,
  BODY_PROFILE_FIELDS,
  DEFAULT_BODY_PROFILE,
  type BodyProfile,
  clearBodyReference,
  effectiveBodyProfile,
  fileToBodyReference,
  loadBodyProfileFields,
  loadBodyReference,
  saveBodyProfileFields,
  saveBodyReference,
} from "@/utils/body-profile";

/**
 * 角色体型设定：全身照的身高/头身比/三围基准。
 *
 * 头像和封面通常只有胸像，模型没有腿长和身高依据；这里用结构化字段精细描述，
 * 或上传一张全身参考图，generate_selfie 会把它们作为 body 参考/约束。
 * 字段留空时回落到默认体型（172cm 苗条）。
 */
export default function BodyProfileCard({ agentId }: { agentId: number }) {
  const [fields, setFields] = useState<BodyProfile>(() =>
    loadBodyProfileFields(agentId),
  );
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFields(loadBodyProfileFields(agentId));
    setReference(loadBodyReference(agentId));
    setError("");
  }, [agentId]);

  const commit = (next: BodyProfile) => {
    setFields(next);
    saveBodyProfileFields(agentId, next);
  };

  const updateField = (field: keyof BodyProfile, value: string) => {
    setFields((prev) => ({ ...prev, [field]: value }));
  };

  const fillDefaults = () => {
    commit({ ...DEFAULT_BODY_PROFILE });
  };

  const clearAll = () => {
    commit({
      height: "",
      build: "",
      headRatio: "",
      bust: "",
      waist: "",
      hips: "",
      skin: "",
      extra: "",
    });
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const dataUrl = await fileToBodyReference(file);
      if (!saveBodyReference(agentId, dataUrl)) {
        setError("参考图保存失败，可能是本地存储空间不足");
        return;
      }
      setReference(dataUrl);
    } catch {
      setError("参考图读取失败，请换一张图片");
    }
  };

  const removeReference = () => {
    clearBodyReference(agentId);
    setReference("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const customized = BODY_PROFILE_FIELDS.some((field) => fields[field]);
  const preview = effectiveBodyProfile(agentId);

  return (
    <details className="mt-3 rounded-xl border border-(--dlg-border-soft) bg-(--dlg-surface)/60">
      <summary className="flex cursor-pointer select-none list-none items-center gap-2 px-3 py-2 text-[11px] text-(--dlg-text-muted) [&::-webkit-details-marker]:hidden">
        <span className="font-medium text-(--dlg-text-mid)">体型设定</span>
        <span className="text-[10px] text-(--dlg-text-faint)">全身照比例</span>
        <span
          className={`ml-auto rounded-full px-1.5 py-px text-[9px] ${
            customized
              ? "bg-(--color-accent)/10 text-(--color-accent)"
              : "bg-(--dlg-surface-strong) text-(--dlg-text-faint)"
          }`}
        >
          {customized ? "自定义" : "默认 172cm"}
        </span>
      </summary>

      <div className="space-y-2.5 border-t border-(--dlg-border-soft) px-3 pb-3 pt-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          {BODY_PROFILE_FIELDS.map((field) => {
            const full = field === "bust" || field === "waist" || field === "hips" || field === "extra";
            return (
              <label
                key={field}
                className={`flex flex-col gap-1 ${full ? "col-span-2" : ""}`}
              >
                <span className="text-[9.5px] text-(--dlg-text-faint)">
                  {BODY_FIELD_LABELS[field]}
                </span>
                <input
                  value={fields[field]}
                  onChange={(event) => updateField(field, event.target.value)}
                  onBlur={() => commit(fields)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  placeholder={BODY_FIELD_PLACEHOLDERS[field]}
                  className="h-7 w-full rounded-md border border-(--dlg-border-soft) bg-(--dlg-panel) px-2 text-[11px] text-(--dlg-text) outline-none transition-colors placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/45"
                />
              </label>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fillDefaults}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-(--dlg-border) px-2 text-[10.5px] text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/45 hover:text-(--dlg-text)"
          >
            <RotateCcw className="size-3" strokeWidth={1.8} />
            填入默认（172cm 苗条）
          </button>
          {customized && (
            <button
              type="button"
              onClick={clearAll}
              className="text-[10px] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text-muted)"
            >
              清空
            </button>
          )}
        </div>

        <div className="rounded-lg bg-(--dlg-surface) px-2.5 py-1.5">
          <span className="text-[9.5px] text-(--dlg-text-faint)">生效描述</span>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-(--dlg-text-mid)">
            {preview}
          </p>
        </div>

        <div className="flex items-center gap-2 border-t border-(--dlg-border-soft) pt-2.5">
          {reference ? (
            <img
              src={reference}
              alt="全身参考"
              className="h-14 w-11 shrink-0 rounded-md border border-(--dlg-border) object-cover"
            />
          ) : null}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-(--dlg-border) px-2 text-[10.5px] text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/45 hover:text-(--dlg-text)"
          >
            <ImagePlus className="size-3" strokeWidth={1.8} />
            {reference ? "更换全身参考图" : "上传全身参考图"}
          </button>
          {reference && (
            <button
              type="button"
              onClick={removeReference}
              aria-label="移除全身参考图"
              className="grid size-7 cursor-pointer place-items-center rounded-md text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-red-500"
            >
              <Trash2 className="size-3" strokeWidth={1.8} />
            </button>
          )}
        </div>

        <p className="text-[10px] leading-relaxed text-(--dlg-text-faint)">
          字段可逐项填写，留空用默认值；上传全身参考图后比例会更稳定。
        </p>
        {error && <p className="text-[10px] text-red-500">{error}</p>}

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
      </div>
    </details>
  );
}
