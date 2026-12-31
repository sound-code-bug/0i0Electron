import { useLayoutEffect, useRef, useState } from "react";
import { Download, ImageOff } from "lucide-react";
import { attachUrl } from "@/utils/attach";
import { downloadImage, imageFileName } from "@/utils/download";
import ImagePreviewDialog from "@/components/composer/ImagePreviewDialog";
import { useMediaFrame } from "@/hooks/use-media-frame";
import {
  chatImageWidth,
  PREVIEW_MEDIA_MAX_HEIGHT,
  PREVIEW_MEDIA_MAX_WIDTH,
} from "@/utils/media-layout";

interface ImageMessageProps {
  imageUrl: string;
  /**
   * 纯图模式：不加边框、不加内边距、不加底色。
   * 图片和文字属于两条独立气泡，图片不该被正文气泡的样式裹住。
   */
  plain?: boolean;
  /** 保存时的文件名（可选） */
  fileName?: string;
  /**
   * 开框用的宽高比（来自出图工具参数里的 size）。
   *
   * 生成中的占位槽就是这个比例。图片落地的第一帧先按它开框、等 onLoad 拿到
   * 真实像素再校正，出图前后是同一个框，不会先缩成 3:4 再撑开。
   */
  initialRatio?: number;
}

export default function ImageMessage({ imageUrl, plain = false, fileName, initialRatio }: ImageMessageProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [ratio, setRatio] = useState(
    initialRatio && Number.isFinite(initialRatio) && initialRatio > 0
      ? initialRatio
      : 3 / 4,
  );
  const frame = useMediaFrame(ratio);
  const source = attachUrl(imageUrl);
  const imageRef = useRef<HTMLImageElement | null>(null);

  /*
   * 图片还没解码完时不能留一个空框：占位槽刚刚让位，空框看起来就像又出了一个
   * 占位。框先画出来（比例与占位槽一致），扫光垫在下面，图片加载完再淡入。
   * 命中缓存时 onLoad 可能不触发，这里用 layout effect 补一次 complete 检查，
   * 缓存图连一帧扫光都不闪。
   */
  useLayoutEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
      setRatio(image.naturalWidth / image.naturalHeight);
      setLoaded(true);
    }
  }, [source]);

  // 生成图片一旦是伪造/已丢失地址，不应继续在对话里留下“图片加载失败”大卡。
  // 普通外链图片仍保留失败提示，方便用户知道链接本身有问题。
  if (failed && /(?:^|\/)ai-generated(?:\/|$)/i.test(imageUrl)) {
    return null;
  }

  const download = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadImage(imageUrl, fileName ?? imageFileName(source));
    } finally {
      window.setTimeout(() => setDownloading(false), 400);
    }
  };

  return (
    <>
      <div
        className="group relative block w-fit max-w-full"
        style={{
          aspectRatio: String(ratio),
          maxWidth: "100%",
          // 与生成占位共用统一宽度，出图前后同尺寸；横竖屏只差比例。
          width: Math.min(frame.width, chatImageWidth(ratio)),
        }}
      >
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          disabled={failed}
          aria-label="放大预览图片"
          title={failed ? "图片加载失败" : "点击放大预览"}
          className={
            plain
              ? "relative block size-full cursor-zoom-in border-0 bg-transparent p-0 outline-none disabled:cursor-default"
              : "relative block size-full cursor-zoom-in overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong) p-0 outline-none transition focus-visible:ring-2 focus-visible:ring-(--color-accent)/35 disabled:cursor-default"
          }
        >
          {failed ? (
            <div className="flex h-40 w-64 max-w-full flex-col items-center justify-center gap-2 text-(--dlg-text-muted)">
              <ImageOff className="size-6" />
              <span className="text-xs">图片加载失败</span>
            </div>
          ) : (
            <>
              {/* 图片落地前的空窗：沿用占位槽那块底和扫光，别给用户一个空白框 */}
              {!loaded && (
                <div
                  className={`pointer-events-none absolute inset-0 overflow-hidden ${
                    plain
                      ? "rounded-2xl border border-(--dlg-border) bg-(--dlg-surface-strong)"
                      : ""
                  }`}
                  aria-hidden="true"
                >
                  <span className="dialogue-image-shimmer absolute inset-0" />
                </div>
              )}
              <img
                ref={imageRef}
                src={source}
                alt="生成图片"
                loading="lazy"
                onLoad={(event) => {
                  const image = event.currentTarget;
                  if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                    setRatio(image.naturalWidth / image.naturalHeight);
                  }
                  setLoaded(true);
                }}
                onError={() => setFailed(true)}
                className={
                  plain
                    ? `block size-full rounded-xl object-contain transition-opacity duration-200 ${
                        loaded ? "opacity-100" : "opacity-0"
                      }`
                    : `block size-full object-contain transition-opacity duration-200 ${
                        loaded ? "opacity-100" : "opacity-0"
                      }`
                }
              />
            </>
          )}
        </button>
        {!failed && (
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading}
            aria-label="下载图片"
            title="下载图片"
            className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/70 focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-60"
          >
            <Download className={`size-4 ${downloading ? "animate-pulse" : ""}`} />
          </button>
        )}
      </div>

      {previewOpen && (
        <ImagePreviewDialog
          src={source}
          alt="生成图片预览"
          fileName={fileName ?? imageFileName(source)}
          onClose={() => setPreviewOpen(false)}
          style={{
            maxHeight: PREVIEW_MEDIA_MAX_HEIGHT,
            maxWidth: PREVIEW_MEDIA_MAX_WIDTH,
          }}
        />
      )}
    </>
  );
}
