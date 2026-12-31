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
    <details open>
      <summary className="flex cursor-pointer select-none list-none items-center gap-2 py-1 text-[12px] text-(--dlg-text-muted) [&::-webkit-details-marker]:hidden">
        <span className="text-[13px] font-semibold tracking-[0.01em] text-(--dlg-text)">体型设定</span>
        <span className="text-[10.5px] text-(--dlg-text-faint)">全身照比例</span>
        <span
          className={`ml-auto text-[11px] font-medium ${
            customized ? "text-(--color-accent)" : "text-(--dlg-text-faint)"
          }`}
        >
          {customized ? "自定义" : "默认 172cm"}
        </span>
      </summary>

      <div className="space-y-4 pt-4">
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
          {BODY_PROFILE_FIELDS.map((field) => {
            const full = field === "bust" || field === "waist" || field === "hips" || field === "extra";
            return (
              <label
                key={field}
                className={`flex flex-col gap-1.5 ${full ? "col-span-2" : ""}`}
              >
                <span className="text-[10.5px] font-medium text-(--dlg-text-muted)">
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
                  className="h-8 w-full rounded-lg border border-(--dlg-border-soft) bg-(--dlg-surface) px-2.5 text-[12px] text-(--dlg-text) outline-none transition-colors placeholder:text-(--dlg-text-faint) focus:border-(--color-accent)/45 focus:bg-(--dlg-panel)"
                />
              </label>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fillDefaults}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-(--dlg-border-soft) px-3 text-[11px] font-medium text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/35 hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            <RotateCcw className="size-3" strokeWidth={1.8} />
            填入默认（172cm 苗条）
          </button>
          {customized && (
            <button
              type="button"
              onClick={clearAll}
              className="cursor-pointer px-1 text-[11px] text-(--dlg-text-faint) transition-colors hover:text-(--dlg-text-muted)"
            >
              清空
            </button>
          )}
        </div>

        <div className="rounded-xl bg-(--dlg-surface) px-3.5 py-3">
          <span className="text-[10.5px] font-medium text-(--dlg-text-muted)">生效描述</span>
          <p className="mt-1 text-[11.5px] leading-[1.7] text-(--dlg-text-mid)">
            {preview}
          </p>
        </div>

        <div className="flex items-center gap-2.5 border-t border-(--dlg-border-soft) pt-4">
          {reference ? (
            <img
              src={reference}
              alt="全身参考"
              className="h-14 w-11 shrink-0 rounded-lg border border-(--dlg-border-soft) object-cover"
            />
          ) : null}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-(--dlg-border-soft) px-3 text-[11px] font-medium text-(--dlg-text-muted) transition-colors hover:border-(--color-accent)/35 hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
          >
            <ImagePlus className="size-3" strokeWidth={1.8} />
            {reference ? "更换全身参考图" : "上传全身参考图"}
          </button>
          {reference && (
            <button
              type="button"
              onClick={removeReference}
              aria-label="移除全身参考图"
              className="grid size-8 cursor-pointer place-items-center rounded-full text-(--dlg-text-faint) transition-colors hover:bg-(--dlg-hover) hover:text-red-500"
            >
              <Trash2 className="size-3" strokeWidth={1.8} />
            </button>
          )}
        </div>

        {error && <p className="text-[10.5px] leading-[1.6] text-red-500">{error}</p>}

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
