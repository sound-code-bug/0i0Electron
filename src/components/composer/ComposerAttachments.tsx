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

/** 附件卡片副标题里的体积，如 9.91KB */
function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0KB";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)}KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)}MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)}GB`;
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
    {/* 附件上限放宽到 12 后，一屏能选很多张：限制可视高度，超出滚动，
        避免输入框被缩略图撑到半屏高。 */}
    <div
      className={`grid max-h-[152px] grid-cols-[repeat(auto-fill,minmax(180px,1fr))] items-start gap-2 overflow-y-auto pb-2 ${className}`}
    >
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
        // 文件名本身带扩展名，副标题只留体积和素材分类，紧凑卡片里才放得下
        const metaText =
          state === "error"
            ? "上传失败"
            : state === "uploading"
              ? "上传中…"
              : `${formatFileSize(item.size)}${typeLabel ? ` · ${typeLabel}` : ""}`;
        return (
          <div
            key={item.id}
            title={title}
            className="group relative flex w-full min-w-0 items-center gap-2 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) py-1 pl-1.5 pr-1"
          >
            <span className="grid size-7 shrink-0 place-items-center">
              {state === "uploading" ? (
                <span
                  className="size-3.5 animate-spin rounded-full border-2 border-(--color-border) border-t-(--color-accent)"
                  aria-hidden="true"
                />
              ) : item.isImage && item.previewUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreview({ src: item.previewUrl as string, name: item.name })
                  }
                  aria-label={`放大预览 ${item.name}`}
                  title="点击放大预览"
                  className="size-7 cursor-zoom-in overflow-hidden rounded-md border border-(--color-border) p-0 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/50"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    draggable={false}
                    className="size-full object-cover"
                  />
                </button>
              ) : state === "error" ? (
                <AlertCircle
                  className="size-6 text-red-500"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <Icon
                  className={`size-6 ${tone}`}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs leading-[15px] text-(--color-text-primary)">
                {item.name}
              </p>
              <p
                className={`truncate text-[10px] leading-[13px] ${
                  state === "error" ? "text-red-500" : "text-(--color-text-secondary)"
                }`}
              >
                {metaText}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`移除 ${item.name}`}
              title="移除附件"
              className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) opacity-0 transition-colors hover:bg-red-500/10 hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100"
            >
              <X className="size-3.5" strokeWidth={2.2} />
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
