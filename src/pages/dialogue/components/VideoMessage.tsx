import { useState } from "react";
import { Download, Film, Maximize2 } from "lucide-react";
import { message } from "@/components/ui/message";
import type { DialogueVideo } from "@/services/api/client-chat";
import { attachUrl } from "@/utils/attach";
import { downloadVideo, videoFileName } from "@/utils/download";
import { useMediaFrame, useVideoAspectRatio } from "@/hooks/use-media-frame";
import VideoPlayer from "./VideoPlayer";
import VideoPreviewDialog from "./VideoPreviewDialog";

interface VideoMessageProps {
  video: DialogueVideo;
  /** 工具参数推导出的首帧比例，在媒体元数据读取完成前避免横竖屏跳变 */
  initialAspect?: number;
}

export default function VideoMessage({
  video,
  initialAspect,
}: VideoMessageProps) {
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const url = attachUrl(video.url);
  const cover = video.cover_url ? attachUrl(video.cover_url) : undefined;
  const ratio = useVideoAspectRatio(
    url,
    initialAspect && initialAspect > 0
      ? initialAspect
      : video.aspect_ratio,
  );
  const frame = useMediaFrame(ratio);

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const saved = await downloadVideo(url, videoFileName(url));
      if (saved) {
        message.success("视频下载成功");
      } else {
        message.warning("已打开视频，请手动保存到本地");
      }
    } finally {
      window.setTimeout(() => setDownloading(false), 400);
    }
  };

  if (failed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex w-fit max-w-[85%] items-center gap-2 rounded-2xl border border-(--dlg-border) bg-(--dlg-surface) px-3.5 py-3 text-xs text-(--dlg-text)"
      >
        <Film className="size-4 text-(--dlg-text-muted)" />
        视频预览加载失败，点击打开
      </a>
    );
  }

  return (
    <>
    <div
      className="group relative w-fit max-w-[86%] overflow-hidden rounded-2xl border border-(--dlg-border) bg-black shadow-[0_18px_48px_-32px_rgba(0,0,0,0.75)]"
      style={{
        aspectRatio: String(ratio),
        maxWidth: "100%",
        width: frame.width,
      }}
    >
      <VideoPlayer
        src={url}
        poster={cover}
        aspectRatio={ratio}
        title="生成视频"
        onError={() => setFailed(true)}
      />

      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-100 transition-opacity focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          aria-label="全屏预览视频"
          title="全屏预览"
          className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          <Maximize2 className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void download()}
          disabled={downloading}
          aria-label="下载视频"
          title="下载视频"
          className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:opacity-60"
        >
          <Download className={`size-4 ${downloading ? "animate-pulse" : ""}`} />
        </button>
      </div>
      {(video.points_consumed ?? 0) > 0 && (
        <div className="border-t border-white/10 bg-black/80 px-3 py-1.5 text-[10px] text-white/70">
          视频生成消耗 {video.points_consumed} 积分
        </div>
      )}
    </div>
    {previewOpen && (
      <VideoPreviewDialog
        src={url}
        poster={cover}
        aspectRatio={ratio}
        onClose={() => setPreviewOpen(false)}
      />
    )}
    </>
  );
}
