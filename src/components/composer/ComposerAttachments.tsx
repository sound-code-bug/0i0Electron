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
        避免输入框被缩略图撑到半屏高。竖版小卡：图在上，名称压在图内下方，体积在图下居中。 */}
    <div
      className={`flex max-h-[184px] flex-wrap items-start gap-2 overflow-y-auto pb-2 ${className}`}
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
        // 文件名本身带扩展名，图下只留体积
        const metaText =
          state === "error"
            ? "上传失败"
            : state === "uploading"
              ? "上传中…"
              : formatFileSize(item.size);
        return (
          <div
            key={item.id}
            title={title}
            className="group relative w-[92px] shrink-0"
          >
            <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-(--color-border) bg-(--color-bg-secondary)">
              {state === "uploading" ? (
                <span
                  className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-2 border-(--color-border) border-t-(--color-accent)"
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
                  className="block size-full cursor-zoom-in p-0 outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/50"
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
                  className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-red-500"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <Icon
                  className={`absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 ${tone}`}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}

              {/* 名称压在图内下方 */}
              <span className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-2 break-words bg-gradient-to-t from-black/80 via-black/45 to-transparent px-1.5 pb-1 pt-3 text-center text-[10px] leading-[13px] text-white">
                {item.name}
              </span>

              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`移除 ${item.name}`}
                title="移除附件"
                className="absolute right-1 top-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white/85 opacity-0 backdrop-blur-sm transition-colors hover:bg-red-500 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
              >
                <X className="size-3" strokeWidth={2.2} />
              </button>
            </div>

            <p
              className={`mt-1 truncate text-center text-[10px] leading-[13px] ${
                state === "error" ? "text-red-500" : "text-(--color-text-secondary)"
              }`}
            >
              {metaText}
            </p>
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
