import { createPortal } from 'react-dom'
import { Download, PencilLine, X } from 'lucide-react'
import type { GeneratedImage } from './types'

interface Props {
  image: GeneratedImage
  onClose: () => void
  onDownload: () => void
  onEdit: () => void
}

export default function FullscreenPreview({
  image,
  onClose,
  onDownload,
  onEdit,
}: Props) {
  return createPortal(
    <div
      className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-[fadeIn_0.2s_ease]"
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
      <div
        className="absolute right-6 top-6 flex items-center gap-2 rounded-full bg-white/10 p-1 backdrop-blur"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onDownload}
          title="下载图片"
          className="flex size-9 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20"
        >
          <Download className="size-4" />
        </button>
        <button
          type="button"
          onClick={onEdit}
          title="修改图片"
          className="flex size-9 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20"
        >
          <PencilLine className="size-4" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="关闭预览"
          className="flex size-9 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>,
    document.body,
  )
}
