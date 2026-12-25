import { useEffect, useRef, useState } from 'react'
import {
  Clapperboard,
  Download,
  Film,
  ImageOff,
  Maximize2,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import VideoPlayer from '@/pages/dialogue/components/VideoPlayer'
import VideoPreviewDialog from '@/pages/dialogue/components/VideoPreviewDialog'
import { useVideoAspectRatio } from '@/hooks/use-media-frame'
import { attachUrl } from '@/utils/attach'
import { parseMediaAspect } from '@/utils/media-layout'
import { fitBox } from '../useElementSize'
import type { GeneratedVideo, VideoRound } from './types'
import type { VideoGenerationController } from './useVideoGeneration'

/** 单条结果与多条结果的展示上限，多条时收小一些避免撑高时间线 */
const SINGLE_BOX = { w: 520, h: 420 }
const MULTI_BOX = { w: 320, h: 300 }

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function formatTime(timestamp: number) {
  const date = new Date(timestamp)
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function RoundChips({ round }: { round: VideoRound }) {
  const points = round.videos.reduce(
    (sum, video) => sum + (video.pointsConsumed || 0),
    0,
  )
  const chips = [
    round.referenceAspect != null ? '参考生成' : '文生视频',
    round.referenceAspect != null
      ? '跟随参考图'
      : round.ratio === 'auto'
        ? '智能比例'
        : round.ratio,
    round.resolution.toUpperCase(),
    round.durationMode === 'auto' ? '智能时长' : `${round.duration} 秒`,
    round.soundOn ? '有声' : '无声',
    `${round.count} 条`,
    round.model || null,
    points > 0 ? `消耗 ${points} 积分` : null,
  ].filter((chip): chip is string => Boolean(chip))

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

interface VideoCardProps {
  video: GeneratedVideo
  solo: boolean
  onDownload: (video: GeneratedVideo) => void
  onOpen: (video: GeneratedVideo) => void
}

function VideoCard({ video, solo, onDownload, onOpen }: VideoCardProps) {
  const url = attachUrl(video.url)
  // 接口声明的画幅可能和成片实际画幅不一致，按媒体真实比例摆放
  const ratio = useVideoAspectRatio(url, video.aspectRatio)
  const box = fitBox(solo ? SINGLE_BOX : MULTI_BOX, ratio)

  return (
    <div
      className="group relative overflow-hidden rounded-2xl border border-(--dlg-border) bg-black shadow-[0_14px_36px_-30px_rgba(0,0,0,0.7)]"
      style={{ width: box.w, height: box.h }}
    >
      <VideoPlayer
        src={url}
        poster={video.coverUrl ? attachUrl(video.coverUrl) : undefined}
        aspectRatio={ratio}
        title="生成视频"
        className="h-full"
      />
      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-100 transition-opacity focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        <button
          type="button"
          onClick={() => onOpen(video)}
          aria-label="全屏预览视频"
          title="全屏预览"
          className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)"
        >
          <Maximize2 className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => onDownload(video)}
          aria-label="下载视频"
          title="下载视频"
          className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)"
        >
          <Download className="size-4" />
        </button>
      </div>
    </div>
  )
}

interface RoundItemProps {
  round: VideoRound
  generation: VideoGenerationController
}

function RoundItem({ round, generation }: RoundItemProps) {
  const {
    downloadVideoFile,
    removeRound,
    regenerateRound,
    generating,
  } = generation
  const [preview, setPreview] = useState<GeneratedVideo | null>(null)
  const solo = round.videos.length <= 1
  const placeholder = fitBox(
    solo ? SINGLE_BOX : MULTI_BOX,
    round.referenceAspect ?? parseMediaAspect(round.ratio),
  )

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
          className="relative overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface)"
          style={{ width: placeholder.w, height: placeholder.h }}
          role="status"
          aria-live="polite"
        >
          <span className="dialogue-image-shimmer pointer-events-none absolute inset-0" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center">
            <div className="flex size-11 items-center justify-center rounded-full bg-(--color-accent)/15">
              <Film className="size-5 animate-pulse text-(--color-accent)" />
            </div>
            <p className="text-[12.5px] font-medium text-(--dlg-text)">
              正在生成视频…
            </p>
            <p className="max-w-[280px] text-[11px] leading-relaxed text-(--dlg-text-muted)">
              画面生成和编码都在后台进行，可以继续使用其他页面
            </p>
            <div className="mt-1 h-1 w-full max-w-[220px] overflow-hidden rounded-full bg-black/20">
              <span
                className="block h-full rounded-full bg-(--color-accent) transition-[width] duration-700"
                style={{ width: `${Math.max(8, round.progress)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {round.status === 'error' && (
        <div
          className="relative overflow-hidden rounded-2xl border border-(--dlg-border) bg-(--dlg-surface)"
          style={{ width: placeholder.w, height: placeholder.h }}
        >
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-(--dlg-surface-strong) text-(--dlg-text-muted)">
              <ImageOff className="size-5" />
            </div>
            <p className="max-w-[360px] text-[12px] leading-relaxed text-(--dlg-text-muted)">
              {round.error || '视频生成失败，请稍后重试。'}
            </p>
          </div>
        </div>
      )}

      {round.status === 'done' && round.videos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {round.videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              solo={solo}
              onDownload={(item) => void downloadVideoFile(item)}
              onOpen={setPreview}
            />
          ))}
        </div>
      )}

      {round.status !== 'generating' && (
        <div className="flex items-center gap-2">
          {round.referenceAspect == null && (
            <button
              type="button"
              disabled={generating}
              onClick={() => regenerateRound(round)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--dlg-surface) px-2.5 py-1.5 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text) disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RefreshCw className="size-3" />
              重新生成
            </button>
          )}
          <button
            type="button"
            onClick={() => removeRound(round)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--dlg-surface) px-2.5 py-1.5 text-[11.5px] text-(--dlg-text-mid) transition-colors hover:bg-(--dlg-surface-strong) hover:text-(--dlg-text)"
          >
            <X className="size-3" />
            移除记录
          </button>
        </div>
      )}

      {preview && (
        <VideoPreviewDialog
          src={attachUrl(preview.url)}
          poster={preview.coverUrl ? attachUrl(preview.coverUrl) : undefined}
          aspectRatio={preview.aspectRatio}
          onClose={() => setPreview(null)}
        />
      )}
    </article>
  )
}

/** 视频对话时间线：提示词、参数标签与生成结果按轮次向上堆叠 */
export default function VideoTimeline({
  generation,
}: {
  generation: VideoGenerationController
}) {
  const { rounds, loadingHistory, generating, clearRounds } = generation
  const bottomRef = useRef<HTMLDivElement>(null)
  const lastRound = rounds[rounds.length - 1]

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [rounds.length, generating, lastRound?.status, lastRound?.progress])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[780px] flex-col gap-7 px-6 py-6">
        {!loadingHistory && rounds.length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void clearRounds()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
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
                <div className="aspect-video w-full max-w-[520px] animate-pulse rounded-2xl bg-(--dlg-surface)" />
              </div>
            ))}
          </div>
        )}

        {!loadingHistory && rounds.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-(--dlg-surface)">
              <Clapperboard className="size-6 text-(--dlg-text-muted)" />
            </div>
            <p className="text-[14px] font-medium text-(--dlg-text)">
              开始你的第一段视频
            </p>
            <p className="max-w-[340px] text-[12px] leading-relaxed text-(--dlg-text-muted)">
              在下方描述画面，选择时长与画幅后点击发送，视频会在后台生成并自动回到这里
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
