import { Film } from "lucide-react";
import { useMediaFrame } from "@/hooks/use-media-frame";

interface VideoGenerationPlaceholderProps {
  /** 视频动作摘要，不传则显示默认文案 */
  hint?: string;
  /** 宽高比；与最终视频一致时出片不会跳动 */
  aspect?: number;
  className?: string;
}

/**
 * 视频生成中的占位块。
 *
 * generate_video 需要提交异步任务并持续轮询，通常要几十秒到数分钟。
 * 这段时间在视频本该出现的位置显示与图片生成一致的扫光和进度线，
 * 让用户明确知道任务仍在进行，而不是只有工具条上的一行小字。
 */
export default function VideoGenerationPlaceholder({
  hint,
  aspect = 16 / 9,
  className = "",
}: VideoGenerationPlaceholderProps) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const frame = useMediaFrame(ratio);

  return (
    <div
      className={`relative max-w-full overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) ${className}`}
      style={{
        aspectRatio: String(ratio),
        maxWidth: "100%",
        width: frame.width,
      }}
      role="status"
      aria-live="polite"
    >
      <span
        className="dialogue-image-shimmer pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
        <Film
          className="size-5 animate-pulse text-(--dlg-text-muted) motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="text-[11.5px] font-medium text-(--dlg-text)">正在生成视频…</span>
        <span className="line-clamp-2 max-w-full text-[10.5px] leading-snug text-(--dlg-text-faint)">
          {hint?.trim() ? hint : "正在渲染画面与动作"}
        </span>
      </div>
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
        aria-hidden="true"
      >
        <span className="dialogue-image-progress block h-full w-1/3 bg-gradient-to-r from-transparent via-(--color-accent) to-transparent" />
      </span>
    </div>
  );
}
