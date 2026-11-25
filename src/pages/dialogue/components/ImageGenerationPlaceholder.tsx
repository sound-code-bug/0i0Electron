import { Image as ImageIcon } from "lucide-react";

interface ImageGenerationPlaceholderProps {
  /** 画面描述（来自工具参数），不传则显示默认文案 */
  hint?: string;
  /** 宽高比；与最终图片一致时出图不会跳动 */
  aspect?: number;
  className?: string;
}

/** 与 ImageMessage 的显示上限保持一致：高度最多 360，宽度最多 480 */
const MAX_HEIGHT = 360;
const MAX_WIDTH = 480;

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
}: ImageGenerationPlaceholderProps) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 3 / 4;
  // 先按高度上限算宽度，再受宽度上限约束：竖图不会被拉成横条
  const width = Math.round(Math.min(MAX_WIDTH, MAX_HEIGHT * ratio));

  return (
    <div
      className={`relative max-w-full overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) ${className}`}
      style={{ width, aspectRatio: String(ratio) }}
      role="status"
      aria-live="polite"
    >
      <span
        className="dialogue-image-shimmer pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
        <ImageIcon
          className="size-5 animate-pulse text-(--dlg-text-muted) motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="text-[11.5px] font-medium text-(--dlg-text)">正在生成图片…</span>
        <span className="line-clamp-2 max-w-full text-[10.5px] leading-snug text-(--dlg-text-faint)">
          {hint?.trim() ? hint : "正在绘制画面"}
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
