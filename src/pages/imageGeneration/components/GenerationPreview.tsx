import { Trash2 } from 'lucide-react'
import CurrentImagePreview from './CurrentImagePreview'
import EmptyState from './EmptyState'
import GeneratingState from './GeneratingState'
import HistoryStrip from './HistoryStrip'
import PreviewSkeleton from './PreviewSkeleton'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  generation: ImageGenerationController
}

/**
 * 右侧创作区：上部是固定的预览舞台，下部是横向历史缩略图带。
 *
 * 舞台按可用空间撑满，不再整页滚动 —— 出图后画面尺寸不会因为历史记录
 * 变多而上下抖动；历史改成一条横带后，同一屏里既能看大图也能换图。
 */
export default function GenerationPreview({ generation }: Props) {
  const {
    history,
    loadingHistory,
    current,
    setCurrent,
    generating,
    ratio,
    count,
    setPreviewOpen,
    generate,
    downloadImage,
    editImage,
    deleteImage,
    clearHistory,
    setPrompt,
  } = generation

  const hasHistory = history.length > 0

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-(--color-bg-primary)">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-(--color-border) px-4 sm:px-6">
        <div className="min-w-0 truncate text-[12.5px] text-(--color-text-secondary)">
          {loadingHistory
            ? '正在读取生成记录…'
            : hasHistory
              ? `共 ${history.length} 张 · 点缩略图切换`
              : '还没有生成记录'}
        </div>
        {!loadingHistory && hasHistory && (
          <button
            type="button"
            onClick={() => void clearHistory()}
            className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
          >
            <Trash2 className="size-3.5" />
            清空
          </button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6 sm:py-5">
        {generating ? (
          <GeneratingState ratio={ratio} count={count} />
        ) : loadingHistory ? (
          <PreviewSkeleton ratio={ratio} />
        ) : current ? (
          <CurrentImagePreview
            image={current}
            onFullscreen={() => setPreviewOpen(true)}
            onDownload={() => void downloadImage(current)}
            onEdit={() => editImage(current)}
            onRegenerate={() => void generate()}
          />
        ) : (
          <EmptyState
            onSelectPrompt={setPrompt}
            hasHistory={hasHistory}
          />
        )}
      </div>

      {(loadingHistory || hasHistory) && (
        <HistoryStrip
          images={history}
          currentId={current?.id}
          loading={loadingHistory}
          onSelect={setCurrent}
          onDownload={(image) => void downloadImage(image)}
          onEdit={editImage}
          onDelete={(image) => void deleteImage(image.id)}
        />
      )}
    </main>
  )
}
