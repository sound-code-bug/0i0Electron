import { useEffect, useRef } from 'react'
import {
  Download,
  Image as ImageIcon,
  ImageOff,
  Maximize2,
  PencilLine,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { RATIOS, STYLES } from './constants'
import type { GeneratedImage, GenerationRound } from './types'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  generation: ImageGenerationController
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function formatTime(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function ratioAspect(ratio: string): string {
  const match = RATIOS.find((item) => item.value === ratio)
  if (!match) return '4 / 3'
  return `${match.w} / ${match.h}`
}

function RoundChips({ round }: { round: GenerationRound }) {
  const styleLabel = STYLES.find((item) => item.value === round.style)?.label
  const chips = [
    round.referenceCount && round.referenceCount > 0 ? '参考生成' : '文生图',
    round.ratio,
    round.quality ? round.quality.toUpperCase() : null,
    round.count ? `${round.count} 张` : null,
    styleLabel && styleLabel !== '无' ? styleLabel : null,
    round.model || null,
  ].filter((item): item is string => Boolean(item))

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip, index) => (
        <span
          key={`${chip}-${index}`}
          className="inline-flex items-center gap-1 rounded-[5px] bg-(--dlg-surface) px-1.5 py-0.5 text-[10.5px] leading-4 text-(--dlg-text-muted)"
        >
          {index === 0 && <Sparkles className="size-2.5" />}
          {chip}
        </span>
      ))}
    </div>
  )
}

interface RoundItemProps {
  round: GenerationRound
  generation: ImageGenerationController
}

function RoundItem({ round, generation }: RoundItemProps) {
  const {
    setCurrent,
    setPreviewOpen,
    downloadImage,
    editImage,
    deleteImage,
    regenerateRound,
    generating,
  } = generation

  const openFullscreen = (image: GeneratedImage) => {
    setCurrent(image)
    setPreviewOpen(true)
  }

  const aspect = ratioAspect(round.ratio)

  return (
    <article className="flex flex-col gap-2.5">
      <time className="text-[11px] tabular-nums text-(--dlg-text-faint)">
        {formatTime(round.createdAt)}
      </time>

      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-(--dlg-text)">
        {round.prompt}
      </p>

      <RoundChips round={round} />

      {round.status === 'generating' && (
        <div
          className="relative w-full max-w-[520px] overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface)"
          style={{ aspectRatio: aspect }}
        >
          <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-transparent via-(--dlg-surface-strong) to-transparent" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5">
            <div className="flex size-11 items-center justify-center rounded-full bg-(--color-accent)/15">
              <Sparkles className="size-5 animate-pulse text-(--color-accent)" />
            </div>
            <p className="text-[12.5px] font-medium text-(--dlg-text)">正在生成…</p>
            <p className="text-[11px] text-(--dlg-text-muted)">
              预计 3~5 秒 · {round.count ?? 1} 张
            </p>
          </div>
        </div>
      )}

      {round.status === 'error' && (
        <div
          className="relative w-full max-w-[520px] overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface)"
          style={{ aspectRatio: aspect }}
        >
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-(--dlg-surface-strong) text-(--dlg-text-muted)">
              <ImageOff className="size-5" />
            </div>
            <p className="max-w-[360px] text-[12px] leading-relaxed text-(--dlg-text-muted)">
              {round.error || '图片生成失败，请稍后重试。'}
            </p>
          </div>
          {round.logId && (
            <div className="absolute inset-x-0 bottom-0 border-t border-(--dlg-border-soft) px-3 py-2 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
              request id: {round.logId}
            </div>
          )}
        </div>
      )}

      {round.status === 'done' && round.images.length > 0 && (
        <div className="w-full max-w-63 overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface)">
          <div
            className={`grid gap-1 p-1 ${
              round.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {round.images.map((image) => (
              <div
                key={image.id}
                className="group relative overflow-hidden rounded-xl bg-(--dlg-surface-strong)"
                style={round.images.length === 1 ? { aspectRatio: aspect } : undefined}
              >
                <img
                  src={image.url}
                  loading="lazy"
                  className={
                    round.images.length === 1
                      ? 'block size-full cursor-zoom-in object-cover'
                      : 'block aspect-square w-full cursor-zoom-in object-cover'
                  }
                  onClick={() => openFullscreen(image)}
                  onError={() =>
                    console.error('[image-generation] 图片加载失败', image.url)
                  }
                />
                <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => openFullscreen(image)}
                    title="全屏预览"
                    className="flex size-7 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65"
                  >
                    <Maximize2 className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadImage(image)}
                    title="下载图片"
                    className="flex size-7 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65"
                  >
                    <Download className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => editImage(image)}
                    title="修改图片"
                    className="flex size-7 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65"
                  >
                    <PencilLine className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteImage(image.id)}
                    title="删除图片"
                    className="flex size-7 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-red-500/80"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {round.logId && (
            <div className="border-t border-(--dlg-border-soft) px-3 py-2 text-[10.5px] tabular-nums text-(--dlg-text-faint)">
              request id: {round.logId}
            </div>
          )}
        </div>
      )}

      {round.status !== 'generating' && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={round.images.length === 0}
            onClick={() => round.images[0] && editImage(round.images[0])}
            className="inline-flex items-center gap-1.5 rounded-lg bg-(--dlg-surface) px-2.5 py-1.5 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-40"
          >
            <PencilLine className="size-3" />
            重新编辑
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => regenerateRound(round)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-(--dlg-surface) px-2.5 py-1.5 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="size-3" />
            重新生成
          </button>
        </div>
      )}
    </article>
  )
}

/** 对话时间线：提示词、参数标签与生成结果按轮次向上堆叠 */
export default function GenerationTimeline({ generation }: Props) {
  const { rounds, loadingHistory, generating, clearHistory } = generation
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [rounds.length, generating])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[780px] flex-col gap-7 px-6 py-6">
        {!loadingHistory && rounds.length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void clearHistory()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
            >
              <Trash2 className="size-3" />
              清空记录
            </button>
          </div>
        )}

        {loadingHistory && rounds.length === 0 && (
          <div className="flex flex-col gap-6">
            {[0, 1].map((item) => (
              <div key={item} className="flex flex-col gap-2.5">
                <div className="h-3 w-20 animate-pulse rounded bg-(--dlg-surface)" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-(--dlg-surface)" />
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((chip) => (
                    <div
                      key={chip}
                      className="h-4 w-12 animate-pulse rounded bg-(--dlg-surface)"
                    />
                  ))}
                </div>
                <div className="aspect-[4/3] w-full max-w-[520px] animate-pulse rounded-2xl bg-(--dlg-surface)" />
              </div>
            ))}
          </div>
        )}

        {!loadingHistory && rounds.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-(--dlg-surface)">
              <ImageIcon className="size-6 text-(--dlg-text-muted)" />
            </div>
            <p className="text-[14px] font-medium text-(--dlg-text)">开始你的第一次生成</p>
            <p className="max-w-[340px] text-[12px] leading-relaxed text-(--dlg-text-muted)">
              在下方输入框描述你想要的画面，选择比例与风格后点击发送即可看到结果
            </p>
          </div>
        )}

        {rounds.map((round) => (
          <RoundItem key={round.id} round={round} generation={generation} />
        ))}

        <div ref={bottomRef} />
      </div>
    </div>
  )
}
