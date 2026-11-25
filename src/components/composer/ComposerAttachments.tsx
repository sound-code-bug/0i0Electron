import {
  AlertCircle,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  type ComposerAttachment,
  wardrobeTypeLabel,
} from "./attachments";
import ImagePreviewDialog from "./ImagePreviewDialog";

const FILE_ICONS = [
  {
    match: /\.(csv|xlsx?|numbers)$/i,
    Icon: FileSpreadsheet,
    tone: "text-emerald-600",
  },
  { match: /\.(pdf)$/i, Icon: FileText, tone: "text-red-500" },
  { match: /\.(docx?|pages|rtf)$/i, Icon: FileText, tone: "text-blue-600" },
  { match: /\.(zip|rar|7z|gz|tar)$/i, Icon: FileArchive, tone: "text-amber-600" },
  {
    match: /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/i,
    Icon: FileImage,
    tone: "text-sky-600",
  },
];

function fileIcon(name: string) {
  return (
    FILE_ICONS.find((item) => item.match.test(name)) ?? {
      Icon: FileText,
      tone: "text-neutral-500",
    }
  );
}

interface ComposerAttachmentsProps {
  items: ComposerAttachment[];
  onRemove: (id: string) => void;
  className?: string;
}

export default function ComposerAttachments({
  items,
  onRemove,
  className = "",
}: ComposerAttachmentsProps) {
  // 点缩略图看大图：96px 的缩略图看不清截图内容
  const [preview, setPreview] = useState<{ src: string; name: string } | null>(null);

  if (items.length === 0) return null;

  return (
    <>
    <div className={`flex flex-wrap items-start gap-3 pb-2 ${className}`}>
      {items.map((item) => {
        const { Icon, tone } = fileIcon(item.name);
        const state = item.uploadStatus ?? "ready";
        const typeLabel = wardrobeTypeLabel(item.wardrobeType);
        const title =
          state === "error"
            ? `${item.name}（上传失败${item.uploadError ? `：${item.uploadError}` : ""}）`
            : state === "uploading"
              ? `${item.name}（上传中）`
              : typeLabel
                ? `${item.name}（素材库 · ${typeLabel}）`
                : item.name;
        return (
          <div key={item.id} className="group relative size-24 shrink-0" title={title}>
            <div
              data-attachment-state={state}
              className="size-full overflow-hidden rounded-2xl bg-(--color-surface-muted)"
            >
              {item.isImage && item.previewUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreview({ src: item.previewUrl as string, name: item.name })
                  }
                  aria-label={`放大预览 ${item.name}`}
                  title="点击放大预览"
                  className="block size-full cursor-zoom-in p-0 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/50"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    draggable={false}
                    className="size-full object-cover"
                  />
                </button>
              ) : state === "uploading" ? (
                <div className="flex size-full items-center justify-center bg-[#8d8d8d]">
                  <span
                    className="size-6 animate-spin rounded-full border-2 border-white/40 border-t-white"
                    aria-hidden="true"
                  />
                </div>
              ) : (
                <div className="flex size-full items-center justify-center bg-(--color-surface-muted)">
                  {state === "error" ? (
                    <AlertCircle
                      className="size-8 text-red-500"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  ) : (
                    <Icon
                      className={`size-8 ${tone}`}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </div>
              )}
            </div>

            {!item.isImage && (
              <span
                className={`absolute bottom-0 left-1/2 flex w-fit max-w-[calc(100%-4px)] -translate-x-1/2 translate-y-1/3 items-center gap-1 rounded-md bg-white px-1.5 py-1 text-[10px] leading-none shadow-[0_1px_3px_rgba(0,0,0,0.18)] ${
                  state === "error" ? "text-red-500" : "text-neutral-700"
                }`}
              >
                {state === "error" ? (
                  <AlertCircle
                    className="size-3 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                ) : (
                  <Icon
                    className={`size-3 shrink-0 ${tone}`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{item.name}</span>
              </span>
            )}

            {/* 素材库选来的图：缩略图下方标出类型（服装 / 动作 / 场景…） */}
            {item.isImage && item.wardrobeType && (
              <span className="absolute bottom-0 left-1/2 flex w-fit max-w-[calc(100%-4px)] -translate-x-1/2 translate-y-1/3 items-center gap-1 rounded-md bg-white px-1.5 py-1 text-[10px] leading-none text-(--color-accent-text) shadow-[0_1px_3px_rgba(0,0,0,0.18)]">
                <span className="truncate">
                  {wardrobeTypeLabel(item.wardrobeType)}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`移除 ${item.name}`}
              title="移除附件"
              className="absolute -right-1.5 -top-1.5 z-10 flex size-5 cursor-pointer items-center justify-center rounded-full border border-black/5 bg-white text-neutral-600 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            >
              <X className="size-3" strokeWidth={2.2} />
            </button>
          </div>
        );
      })}
    </div>

    {preview && (
      <ImagePreviewDialog
        src={preview.src}
        alt={preview.name}
        fileName={preview.name}
        onClose={() => setPreview(null)}
      />
    )}
    </>
  );
}

/** 拖拽文件到输入框时的提示层 */
export function ComposerDropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-(--color-accent) bg-(--color-accent)/8">
      <span className="rounded-full bg-(--color-accent) px-3 py-1 text-[11px] font-medium text-white shadow-sm">
        松开鼠标添加文件
      </span>
    </div>
  );
}
