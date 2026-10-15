import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ImageOff, Loader2, X } from "lucide-react";
import DialogueIconButton from "./DialogueIconButton";
import { attachUrl } from "@/utils/attach";

interface ImageMessageProps {
  imageUrl: string;
}

function imageFilename(url: string): string {
  const pathname = url.split("?")[0]?.split("#")[0] ?? "";
  const name = pathname.split("/").pop()?.trim();
  return name || `generated-image-${Date.now()}.jpg`;
}

export default function ImageMessage({ imageUrl }: ImageMessageProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  const downloadTimerRef = useRef<number | null>(null);
  const source = attachUrl(imageUrl);

  useEffect(() => {
    if (!previewOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewOpen]);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const download = async () => {
    if (downloading) return;
    setDownloading(true);

    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = imageFilename(source);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const anchor = document.createElement("a");
      anchor.href = source;
      anchor.download = imageFilename(source);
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

  return (
    <>
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        disabled={failed}
        aria-label="放大预览图片"
        title={failed ? "图片加载失败" : "点击放大预览"}
        className="block max-w-[86%] cursor-zoom-in overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) p-0 outline-none transition focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:cursor-default"
      >
        {failed ? (
          <div className="flex h-40 w-64 max-w-full flex-col items-center justify-center gap-2 text-(--dlg-text-muted)">
            <ImageOff className="size-6" />
            <span className="text-xs">图片加载失败</span>
          </div>
        ) : (
          <img
            src={source}
            alt="生成图片"
            loading="lazy"
            onError={() => setFailed(true)}
            className="max-h-[520px] w-full object-contain"
          />
        )}
      </button>

      {previewOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="图片预览"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm sm:p-10"
            onClick={() => setPreviewOpen(false)}
          >
            <div
              className="relative flex max-h-full max-w-full items-center justify-center"
              onClick={(event) => event.stopPropagation()}
            >
              <img
                src={source}
                alt="生成图片预览"
                onError={() => {
                  setFailed(true);
                  setPreviewOpen(false);
                }}
                className="max-h-[calc(100vh-2rem)] max-w-[calc(100vw-2rem)] rounded-xl object-contain shadow-2xl sm:max-h-[calc(100vh-5rem)] sm:max-w-[calc(100vw-5rem)]"
              />
              <div className="absolute right-3 top-3 flex items-center gap-2 rounded-xl border border-white/15 bg-black/55 p-1 backdrop-blur-md">
                <DialogueIconButton
                  icon={downloading ? Loader2 : Download}
                  label={downloading ? "正在下载" : "下载图片"}
                  onClick={() => void download()}
                  disabled={downloading}
                  size="lg"
                  className="text-white hover:bg-white/15 hover:text-white disabled:opacity-70"
                />
                <DialogueIconButton
                  icon={X}
                  label="关闭预览"
                  onClick={() => setPreviewOpen(false)}
                  size="lg"
                  className="text-white hover:bg-white/15 hover:text-white"
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
