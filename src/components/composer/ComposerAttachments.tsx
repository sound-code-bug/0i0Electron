import { useState } from "react";
import {
  AlertCircle,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  X,
} from "lucide-react";
import type { ComposerAttachment } from "./attachments";
import FilePreviewDialog from "./FilePreviewDialog";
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
  const [previewItem, setPreviewItem] = useState<ComposerAttachment | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    name: string;
  } | null>(null);
  if (items.length === 0) return null;

  return (
    <>
      <div className={`flex flex-wrap items-start gap-3 pb-2 ${className}`}>
        {items.map((item) => {
          const { Icon, tone } = fileIcon(item.name);
          const showImage = item.isImage && Boolean(item.previewUrl);
          const uploadState = item.uploadStatus ?? "ready";
          const canPreview = !showImage && uploadState === "ready" && Boolean(item.serverId);
          const canOpen = canPreview || showImage;
          return (
            <div key={item.id} className="group relative size-24 shrink-0" title={item.name}>
              <button
                type="button"
                disabled={!canOpen}
                onClick={() => {
                  if (showImage && item.previewUrl) {
                    setPreviewImage({ src: item.previewUrl, name: item.name });
                  } else if (canPreview) {
                    setPreviewItem(item);
                  }
                }}
                aria-label={canOpen ? `预览 ${item.name}` : item.name}
                className={`size-full overflow-hidden rounded-2xl bg-(--color-surface-muted) text-left outline-none focus-visible:ring-2 focus-visible:ring-(--dlg-accent-text)/35 ${
                  canOpen ? "cursor-zoom-in" : ""
                } ${uploadState === "error" ? "ring-1 ring-red-500/60" : ""}`}
                data-attachment-state={uploadState}
              >
              {showImage ? (
                <img
                  src={item.previewUrl}
                  alt={item.name}
                  draggable={false}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center bg-[#8d8d8d]">
                  {uploadState === "uploading" ? (
                    <span
                      className="size-6 animate-spin rounded-full border-2 border-white/40 border-t-white"
                      aria-label="正在上传附件"
                    />
                  ) : (
                    <span className="flex size-10 items-center justify-center rounded-xl bg-white/90 shadow-sm">
                      {uploadState === "error" ? (
                        <AlertCircle
                          className="size-5 text-red-500"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      ) : (
                        <Icon
                          className={`size-5 ${tone}`}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  )}
                </div>
              )}
              </button>

              {!showImage && (
                <button
                  type="button"
                  disabled={!canPreview}
                  onClick={() => {
                    if (canPreview) setPreviewItem(item);
                  }}
                  className={`absolute bottom-0 left-1/2 flex w-fit max-w-[calc(100%-4px)] -translate-x-1/2 translate-y-1/3 items-center gap-1 rounded-md bg-white px-1.5 py-1 text-[10px] leading-none text-neutral-700 shadow-[0_1px_3px_rgba(0,0,0,0.18)] ${
                    canPreview ? "cursor-zoom-in" : ""
                  }`}
                >
                  <Icon
                    className={`size-3 shrink-0 ${tone}`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.name}</span>
                </button>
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
      {previewItem?.serverId && (
        <FilePreviewDialog
          fileId={previewItem.serverId}
          fallbackName={previewItem.name}
          onClose={() => setPreviewItem(null)}
        />
      )}
      {previewImage && (
        <ImagePreviewDialog
          src={previewImage.src}
          alt={previewImage.name}
          fileName={previewImage.name}
          onClose={() => setPreviewImage(null)}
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
