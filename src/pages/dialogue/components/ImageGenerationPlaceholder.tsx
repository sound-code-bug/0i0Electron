import { Image as ImageIcon, ImageOff } from "lucide-react";
import { useMediaFrame } from "@/hooks/use-media-frame";
import { chatImageWidth } from "@/utils/media-layout";

interface ImageGenerationPlaceholderProps {
  /** 画面描述（来自工具参数），不传则显示默认文案 */
  hint?: string;
  /** 宽高比；与最终图片一致时出图不会跳动 */
  aspect?: number;
  className?: string;
  /**
   * generating：扫光 + 进度线；failed：同尺寸静态占位。
   * 失败时占位不能塌掉——先占一个大图位、失败后整块消失，
   * 消息区高度骤降，观感很差。失败占位与生成占位同框，只换文案。
   */
  status?: "generating" | "failed";
  /** 覆盖默认标题（生成中/失败），如中断时显示「图片生成已中断」 */
  title?: string;
}

/**
 * 图片生成中的占位块。
 *
 * generate_image / generate_selfie 在客户端执行，通常要十几秒到一分钟。
 * 这段时间里消息区原本没有任何东西——只有工具条上一行「生成图片：…」，
 * 用户很容易以为卡住了。这里在图片本该出现的位置先占一个同尺寸的槽位，
 * 用扫光 + 进度线表示"图正在画"，出图后由 ImageMessage 顶替。
 */
export default function ImageGenerationPlaceholder({
  hint,
  aspect = 3 / 4,
  className = "",
  status = "generating",
  title,
}: ImageGenerationPlaceholderProps) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 3 / 4;
  const frame = useMediaFrame(ratio);
  const failed = status === "failed";

  return (
    <div
      className={`relative max-w-full overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) ${className}`}
      style={{
        aspectRatio: String(ratio),
        maxWidth: "100%",
        width: Math.min(frame.width, chatImageWidth(ratio)),
      }}
      role="status"
      aria-live="polite"
    >
      {!failed && (
        <span
          className="dialogue-image-shimmer pointer-events-none absolute inset-0"
          aria-hidden="true"
        />
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
        {failed ? (
          <ImageOff
            className="size-5 text-(--dlg-text-muted)"
            aria-hidden="true"
          />
        ) : (
          <ImageIcon
            className="size-5 animate-pulse text-(--dlg-text-muted) motion-reduce:animate-none"
            aria-hidden="true"
          />
        )}
        <span className="text-[11.5px] font-medium text-(--dlg-text)">
          {title ?? (failed ? "图片生成失败" : "正在生成图片…")}
        </span>
        <span className="line-clamp-3 max-w-full text-[10.5px] leading-snug text-(--dlg-text-faint)">
          {hint?.trim() ? hint : failed ? "这张没能生成出来，可以再试一次" : "正在绘制画面"}
        </span>
      </div>
      {!failed && (
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          aria-hidden="true"
        >
          <span className="dialogue-image-progress block h-full w-1/3 bg-gradient-to-r from-transparent via-(--color-accent) to-transparent" />
        </span>
      )}
    </div>
  );
}
