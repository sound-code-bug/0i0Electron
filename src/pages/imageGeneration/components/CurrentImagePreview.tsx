import { Download, Maximize2, PencilLine, RefreshCw } from 'lucide-react'
import ActionButton from './ActionButton'
import { STYLES } from './constants'
import type { GeneratedImage } from './types'

interface Props {
  image: GeneratedImage
  onFullscreen: () => void
  onDownload: () => void
  onEdit: () => void
  onRegenerate: () => void
}

export default function CurrentImagePreview({
  image,
  onFullscreen,
  onDownload,
  onEdit,
  onRegenerate,
}: Props) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center animate-[fadeIn_0.3s_ease]">
      <div className="group relative overflow-hidden rounded-2xl border border-(--color-border) shadow-[0_8px_40px_rgba(0,0,0,0.4)]">
        <img
          src={image.url}
          alt=""
          className="block max-h-[560px] w-auto object-contain"
          onError={() => console.error('[image-generation] 图片加载失败', image.url)}
        />
        <div className="absolute inset-0 flex items-end justify-center gap-2 bg-gradient-to-t from-black/70 via-transparent to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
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

      <p className="mt-4 max-w-2xl text-center text-[12.5px] leading-relaxed text-(--color-text-secondary)">
        {image.prompt}
      </p>

      <div className="mt-2 flex items-center gap-3 text-[10.5px] text-(--color-text-secondary)/70">
        <span>{image.ratio}</span>
        <span>·</span>
        <span>{STYLES.find((item) => item.value === image.style)?.label ?? '无'}</span>
      </div>
    </div>
  )
}
