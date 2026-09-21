import { Download, PencilLine, Trash2 } from 'lucide-react'
import type { GeneratedImage } from './types'

interface Props {
  image: GeneratedImage
  onSelect: () => void
  onDownload: () => void
  onEdit: () => void
  onDelete: () => void
}

export default function HistoryItem({
  image,
  onSelect,
  onDownload,
  onEdit,
  onDelete,
}: Props) {
  return (
    <div
      onClick={onSelect}
      className="group relative aspect-square cursor-pointer overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-secondary) transition-all hover:border-(--color-accent)/40 hover:shadow-[0_4px_16px_rgba(0,0,0,0.3)]"
    >
      <img
        src={image.url}
        alt=""
        className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
        onError={() =>
          console.error('[image-generation] 历史图片加载失败', image.url)
        }
      />

      <div className="absolute inset-0 flex items-start justify-end gap-1 bg-gradient-to-b from-black/60 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onDownload()
          }}
          className="flex size-6 items-center justify-center rounded-md bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
          title="下载"
        >
          <Download className="size-3" />
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onEdit()
          }}
          className="flex size-6 items-center justify-center rounded-md bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
          title="修改"
        >
          <PencilLine className="size-3" />
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onDelete()
          }}
          className="flex size-6 items-center justify-center rounded-md bg-white/15 text-white backdrop-blur transition-colors hover:bg-red-500/80"
          title="删除"
        >
          <Trash2 className="size-3" />
        </button>
      </div>
    </div>
  )
}
