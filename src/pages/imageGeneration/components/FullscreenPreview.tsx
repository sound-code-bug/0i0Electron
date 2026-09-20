import { X } from 'lucide-react'
import type { GeneratedImage } from './types'

interface Props {
  image: GeneratedImage
  onClose: () => void
}

export default function FullscreenPreview({ image, onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-[fadeIn_0.2s_ease]"
      onClick={onClose}
    >
      <img
        src={image.url}
        alt=""
        className="max-h-[90vh] max-w-[90vw] rounded-2xl shadow-2xl animate-[zoomIn_0.3s_cubic-bezier(0.16,1,0.3,1)]"
        onClick={(event) => event.stopPropagation()}
        onError={() =>
          console.error('[image-generation] 预览图片加载失败', image.url)
        }
      />
      <button
        type="button"
        onClick={onClose}
        className="absolute right-6 top-6 flex size-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"
      >
        <X className="size-5" />
      </button>
    </div>
  )
}
