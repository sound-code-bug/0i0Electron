import { Download, Maximize2, PencilLine, RefreshCw } from 'lucide-react'
import ActionButton from './ActionButton'
import { STYLES } from './constants'
import { useElementSize } from './useElementSize'
import type { GeneratedImage } from './types'

interface Props {
  image: GeneratedImage
  onFullscreen: () => void
  onDownload: () => void
  onEdit: () => void
  onRegenerate: () => void
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * 舞台大图：图片按可用空间等比内接，信息条固定高度垫在下方。
 *
 * 信息条不随图片尺寸变化而伸缩，这样加载骨架 → 真实图片时下方不会跳。
 */
export default function CurrentImagePreview({
  image,
  onFullscreen,
  onDownload,
  onEdit,
  onRegenerate,
}: Props) {
  const { ref, size } = useElementSize()
  const styleLabel = STYLES.find((item) => item.value === image.style)?.label

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center">
        <div
          className="group relative overflow-hidden rounded-2xl border border-(--color-border) shadow-[0_12px_44px_rgba(0,0,0,0.42)]"
          style={{ maxWidth: size.w, maxHeight: size.h }}
        >
          <img
            src={image.url}
            alt=""
            className="block h-auto w-auto animate-[fadeIn_0.25s_ease]"
            style={{ maxWidth: size.w, maxHeight: size.h }}
            onError={() =>
              console.error('[image-generation] 图片加载失败', image.url)
            }
          />
          <div className="absolute inset-0 flex items-end justify-center gap-2 bg-gradient-to-t from-black/70 via-transparent to-transparent p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <ActionButton
              icon={<Maximize2 className="size-3.5" />}
              label="全屏"
              onClick={onFullscreen}
            />
            <ActionButton
              icon={<Download className="size-3.5" />}
              label="下载"
              onClick={onDownload}
            />
            <ActionButton
              icon={<PencilLine className="size-3.5" />}
              label="修改"
              onClick={onEdit}
            />
            <ActionButton
              icon={<RefreshCw className="size-3.5" />}
              label="重生成"
              onClick={onRegenerate}
            />
          </div>
        </div>
      </div>

      <div className="mt-3 flex h-[70px] shrink-0 flex-col items-center overflow-hidden">
        <p
          className="line-clamp-2 max-w-[620px] text-center text-[12px] leading-relaxed text-(--color-text-secondary)"
          title={image.prompt}
        >
          {image.prompt}
        </p>
        <div className="mt-1 flex items-center gap-2 text-[10.5px] text-(--color-text-secondary)/70">
          <span className="tabular-nums">{image.ratio}</span>
          <span>·</span>
          <span>{styleLabel && styleLabel !== '无' ? styleLabel : '默认风格'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatTime(image.createdAt)}</span>
        </div>
      </div>
    </div>
  )
}
