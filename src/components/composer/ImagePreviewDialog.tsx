import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, Minus, Plus, X } from "lucide-react";

interface ImagePreviewDialogProps {
  src: string;
  alt?: string;
  fileName?: string;
  onClose: () => void;
}

function imageFilename(url: string, fallback?: string): string {
  if (fallback?.trim()) return fallback.trim();
  const pathname = url.split("?")[0]?.split("#")[0] ?? "";
  const name = pathname.split("/").pop()?.trim();
  return name || `image-${Date.now()}.jpg`;
}

export default function ImagePreviewDialog({
  src,
  alt = "图片预览",
  fileName,
  onClose,
}: ImagePreviewDialogProps) {
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "+" || event.key === "=") {
        setZoom((value) => Math.min(3, value + 0.1));
      }
      if (event.key === "-") {
        setZoom((value) => Math.max(0.4, value - 0.1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  useEffect(
    () => () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    },
    [],
  );

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    const name = imageFilename(src, fileName);
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const anchor = document.createElement("a");
      anchor.href = src;
      anchor.download = name;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.click();
    } finally {
      downloadTimerRef.current = window.setTimeout(
        () => setDownloading(false),
        500,
      );
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[100] flex flex-col bg-black/65 backdrop-blur-2xl backdrop-saturate-150"
      onClick={onClose}
    >
      <div
        className="relative z-10 flex items-center gap-2 border-b border-white/10 bg-black/55 px-4 py-2.5 text-white backdrop-blur-md"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {fileName || alt}
        </div>
        <button
          type="button"
          onClick={() => setZoom((value) => Math.max(0.4, value - 0.1))}
          aria-label="缩小"
          title="缩小"
          className="flex size-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/15 hover:text-white"
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom(1)}
          title="恢复原始比例"
          className="min-w-12 rounded-lg px-2 py-1.5 text-[11px] tabular-nums text-white/75 transition-colors hover:bg-white/15 hover:text-white"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoom((value) => Math.min(3, value + 0.1))}
          aria-label="放大"
          title="放大"
          className="flex size-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/15 hover:text-white"
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void download()}
          disabled={downloading}
          aria-label="下载图片"
          title="下载图片"
          className="flex size-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-50"
        >
          {downloading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭预览"
          title="关闭预览"
          className="flex size-8 items-center justify-center rounded-lg text-white/75 transition-colors hover:bg-white/15 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-10">
        <img
          src={src}
          alt={alt}
          draggable={false}
          onClick={(event) => event.stopPropagation()}
          className="max-h-[calc(100vh-6rem)] max-w-[calc(100vw-3rem)] select-none rounded-lg object-contain shadow-2xl transition-transform duration-150"
          style={{ transform: `scale(${zoom})` }}
        />
      </div>
    </div>,
    document.body,
  );
}
