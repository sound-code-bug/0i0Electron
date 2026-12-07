import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Film, Loader2, X } from "lucide-react";
import { message } from "@/components/ui/message";
import { downloadVideo, videoFileName } from "@/utils/download";
import { useMediaFrame } from "@/hooks/use-media-frame";
import { parseMediaAspect } from "@/utils/media-layout";
import VideoPlayer from "./VideoPlayer";

interface VideoPreviewDialogProps {
  aspectRatio?: number | string;
  fileName?: string;
  onClose: () => void;
  poster?: string;
  src: string;
}

export default function VideoPreviewDialog({
  aspectRatio,
  fileName,
  onClose,
  poster,
  src,
}: VideoPreviewDialogProps) {
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hasMenuBar] = useState<boolean>(() =>
    typeof document === "undefined"
      ? false
      : Boolean(document.querySelector('[data-with-menubar="true"]')),
  );
  const ratio = parseMediaAspect(aspectRatio);
  const frame = useMediaFrame(ratio, "preview");

  const download = useCallback(async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const saved = await downloadVideo(src, fileName ?? videoFileName(src));
      if (saved) {
        message.success("视频下载成功");
      } else {
        message.warning("已打开视频，请手动保存到本地");
      }
    } finally {
      window.setTimeout(() => setDownloading(false), 400);
    }
  }, [downloading, fileName, src]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s"
      ) {
        event.preventDefault();
        void download();
      } else if (event.key === "Escape" && !document.fullscreenElement) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [download, onClose]);

  const stopBubble = (event: React.MouseEvent) => event.stopPropagation();

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="视频预览"
      onClick={onClose}
      className={`fixed inset-x-0 bottom-0 z-[100] overflow-hidden bg-black/75 backdrop-blur-2xl backdrop-saturate-150 animate-preview-backdrop-in ${
        hasMenuBar ? "top-9" : "top-0"
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_38%,rgba(0,0,0,0.55)_100%)]"
      />

      <div className="absolute inset-0 flex items-center justify-center px-4 py-16 sm:p-12">
        {failed ? (
          <div
            onClick={stopBubble}
            className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-black/35 px-10 py-8 text-white/70"
          >
            <Film className="size-8 text-white/50" />
            <span className="text-sm">视频加载失败</span>
          </div>
        ) : (
          <div
            onClick={stopBubble}
            className="overflow-hidden rounded-xl border border-white/10 bg-black shadow-[0_24px_90px_rgba(0,0,0,0.65)]"
            style={{
              aspectRatio: String(ratio),
              maxWidth: "100%",
              width: frame.width,
            }}
          >
            <VideoPlayer
              src={src}
              poster={poster}
              aspectRatio={aspectRatio}
              title="生成视频"
              onError={() => setFailed(true)}
            />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        aria-label="关闭视频预览"
        title="关闭预览 (Esc)"
        className="absolute right-3 top-3 flex size-9 items-center justify-center text-white/75 drop-shadow transition hover:scale-110 hover:text-white active:scale-95 sm:right-5 sm:top-4"
      >
        <X className="size-5 stroke-[1.8]" />
      </button>

      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void download();
        }}
        disabled={downloading}
        aria-label="下载视频"
        title="下载视频 (Ctrl+S)"
        className="absolute bottom-4 right-4 flex size-9 items-center justify-center text-white/75 drop-shadow transition hover:scale-110 hover:text-white active:scale-95 disabled:opacity-50 sm:bottom-5 sm:right-5"
      >
        {downloading ? (
          <Loader2 className="size-5 animate-spin stroke-[1.8]" />
        ) : (
          <Download className="size-5 stroke-[1.8]" />
        )}
      </button>
    </div>,
    document.body,
  );
}
