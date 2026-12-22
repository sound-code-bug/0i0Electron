import { useRef, type KeyboardEvent } from 'react'
import {
  Clapperboard,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import SettingSelect from '@/components/settings/components/SettingSelect'
import { attachUrl } from '@/utils/attach'
import { parseMediaAspect } from '@/utils/media-layout'
import VideoPlayer from '@/pages/dialogue/components/VideoPlayer'
import { useElementSize } from '@/pages/imageGeneration/components/useElementSize'
import {
  VIDEO_DURATIONS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
} from './constants'
import type { VideoGenerationController } from './useVideoGeneration'
import { useVideoGeneration } from './useVideoGeneration'

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function VideoPromptPanel({
  generation,
}: {
  generation: VideoGenerationController
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const {
    prompt,
    setPrompt,
    duration,
    setDuration,
    ratio,
    setRatio,
    resolution,
    setResolution,
    reference,
    chooseReference,
    removeReference,
    options,
    videoModelId,
    setVideoModelId,
    videoModels,
    selectedVideoModel,
    generating,
    error,
    estimatedPoints,
    availablePoints,
    generate,
  } = generation

  const insufficientPoints =
    Boolean(options) && estimatedPoints > availablePoints
  const videoModelOptions = videoModels.map((item) => {
    const price =
      item.points_per_second > 0
        ? `${item.points_per_second} 积分/秒`
        : '免费'
    return {
      value: item.model.identifier,
      label: item.model.name || item.model.identifier,
      hint: [item.model.provider, item.model.identifier, price]
        .filter(Boolean)
        .join(' · '),
    }
  })
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      void generate()
    }
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-(--color-border) bg-(--color-bg-secondary)/30 md:h-full md:w-[360px] md:border-b-0 md:border-r">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-(--color-border) px-4 sm:px-5">
        <div className="flex size-7 items-center justify-center rounded-lg bg-(--color-accent)/15">
          <Clapperboard className="size-3.5 text-(--color-accent)" />
        </div>
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold">视频生成</h1>
          {selectedVideoModel?.model.name && (
            <p className="truncate text-[10px] text-(--color-text-secondary)">
              {selectedVideoModel.model.name}
            </p>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-5 p-4 sm:p-5 md:overflow-y-auto">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">视频模型</label>
            <span className="text-[10.5px] text-(--color-text-secondary)">
              {videoModels.length > 0 ? `${videoModels.length} 个可用` : ''}
            </span>
          </div>
          <SettingSelect
            value={videoModelId}
            options={videoModelOptions}
            onChange={setVideoModelId}
            disabled={generating || videoModels.length === 0}
            placeholder={videoModels.length === 0 ? '正在读取模型…' : '请选择视频模型'}
            className="!h-10 w-full text-[12.5px]"
          />
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label className="text-[12.5px] font-medium">
              描述 <span className="text-red-500 dark:text-red-400">*</span>
            </label>
            <span className="text-[10.5px] tabular-nums text-(--color-text-secondary)">
              {prompt.length}/2000
            </span>
          </div>
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value.slice(0, 2000))}
            onKeyDown={handleKeyDown}
            rows={6}
            placeholder="描述人物、动作、场景和镜头，例如：傍晚的海边，女生回头看向镜头，风吹动头发，固定机位，电影感…"
            className="w-full resize-none rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3.5 py-3 text-[13px] leading-relaxed outline-none transition-all placeholder:text-(--color-text-secondary)/70 focus:border-(--color-accent) focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]"
          />
          <p className="mt-1.5 text-[10.5px] text-(--color-text-secondary)">
            ⌘ + Enter 快速生成
          </p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label className="text-[12.5px] font-medium">首帧参考图</label>
            <span className="text-[10.5px] text-(--color-text-secondary)">
              可选
            </span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => {
              void chooseReference(event.target.files?.[0])
              event.currentTarget.value = ''
            }}
          />
          {reference ? (
            <div className="flex items-center gap-3 rounded-xl border border-(--color-accent)/25 bg-(--color-accent)/8 p-2.5">
              <img
                src={reference.url}
                alt="首帧参考图"
                className="h-16 w-12 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-medium">{reference.name}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-(--color-text-secondary)">
                  视频会从这张图开始，画幅跟随图片。
                </p>
              </div>
              <button
                type="button"
                onClick={removeReference}
                title="移除首帧参考图"
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center gap-3 rounded-xl border border-dashed border-(--color-border) bg-(--color-bg-primary) p-3 text-left transition-colors hover:border-(--color-accent)/45"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-(--color-surface-muted) text-(--color-text-secondary)">
                <ImagePlus className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[12px] font-medium">选择首帧图片</span>
                <span className="mt-0.5 block text-[10px] text-(--color-text-secondary)">
                  不选则按描述生成
                </span>
              </span>
            </button>
          )}
        </div>

        <div>
          <label className="mb-2 block text-[12.5px] font-medium">时长</label>
          <div className="grid grid-cols-2 gap-2">
            {VIDEO_DURATIONS.map((item) => {
              const active = duration === item.value
              const supported =
                !selectedVideoModel ||
                selectedVideoModel.durations.includes(item.value)
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={!supported}
                  onClick={() => setDuration(item.value)}
                  className={`rounded-lg border px-3 py-2 text-[12px] transition-all ${
                    active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)'
                      : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-[12.5px] font-medium">画幅</label>
          <div className="grid grid-cols-3 gap-2">
            {VIDEO_RATIOS.map((item) => {
              const active = ratio === item.value
              const supported =
                !selectedVideoModel ||
                selectedVideoModel.aspect_ratios.includes(item.value)
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={Boolean(reference) || !supported}
                  onClick={() => setRatio(item.value)}
                  className={`rounded-lg border px-2 py-2 text-[12px] transition-all ${
                    active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10 font-medium text-(--color-accent-text)'
                      : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/30'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-[12.5px] font-medium">清晰度</label>
          <div className="grid grid-cols-3 gap-2">
            {VIDEO_RESOLUTIONS.map((item) => {
              const active = resolution === item.value
              const supported =
                !selectedVideoModel ||
                selectedVideoModel.resolutions.includes(item.value)
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={!supported}
                  onClick={() => setResolution(item.value)}
                  className={`rounded-lg border px-2 py-2 text-center transition-all ${
                    active
                      ? 'border-(--color-accent)/40 bg-(--color-accent)/10'
                      : 'border-(--color-border) hover:border-(--color-accent)/30'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  <span className="block text-[12px] font-medium">{item.label}</span>
                  <span className="mt-0.5 block text-[10px] text-(--color-text-secondary)">
                    {item.value}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-lg border border-red-500/20 bg-red-500/8 px-3 py-2 text-[11px] leading-relaxed text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 z-10 shrink-0 border-t border-(--color-border) bg-(--color-bg-secondary) p-4 md:static md:bg-transparent">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-(--color-text-secondary)">
            预计消耗
            <b
              className={`ml-1 tabular-nums ${
                insufficientPoints
                  ? 'text-red-500 dark:text-red-400'
                  : 'text-(--color-accent-text)'
              }`}
            >
              {estimatedPoints}
            </b>
            积分
          </span>
          <span className="tabular-nums text-(--color-text-secondary)">
            {options ? `余额 ${availablePoints}` : '价格读取中…'}
          </span>
        </div>
        <Button
          className="h-11 w-full gap-2 bg-(--color-accent-strong) text-(--color-accent-fg) transition-all hover:opacity-90 active:scale-[0.98]"
          onClick={() => void generate()}
          disabled={generating || !prompt.trim() || insufficientPoints}
        >
          {generating ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              生成中…
            </>
          ) : (
            <>
              <Sparkles className="size-4" />
              生成视频
            </>
          )}
        </Button>
      </div>
    </aside>
  )
}

function VideoStage({
  generation,
}: {
  generation: VideoGenerationController
}) {
  const { current, generating, task, ratio, reference, downloadVideoFile } =
    generation
  const { ref, size } = useElementSize()
  const stageRatio = current
    ? parseMediaAspect(current.aspectRatio)
    : (reference?.aspect || parseMediaAspect(ratio))
  const width = Math.max(1, Math.min(size.w, size.h * stageRatio))
  const height = Math.max(1, width / stageRatio)
  const progress = Math.max(0, Math.min(100, task?.progress ?? 0))

  return (
    <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center">
      {generating ? (
        <div
          className="relative overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)"
          style={{ width, maxWidth: '100%', aspectRatio: String(stageRatio) }}
          role="status"
          aria-live="polite"
        >
          <span className="dialogue-image-shimmer pointer-events-none absolute inset-0" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-5 text-center">
            <Film className="size-6 animate-pulse text-(--color-accent)" />
            <p className="text-[13px] font-medium">
              {task?.status === 'queued' ? '任务排队中…' : '正在生成视频…'}
            </p>
            <p className="max-w-[300px] text-[10.5px] leading-relaxed text-(--color-text-secondary)">
              画面生成和编码都在后台进行，可以继续使用其他页面。
            </p>
          </div>
          <div className="absolute inset-x-5 bottom-5 h-1 overflow-hidden rounded-full bg-black/25">
            <span
              className="block h-full rounded-full bg-(--color-accent) transition-[width] duration-700"
              style={{ width: `${Math.max(8, progress)}%` }}
            />
          </div>
        </div>
      ) : current ? (
        <div
          className="group relative overflow-hidden rounded-2xl border border-(--color-border) bg-black shadow-[0_12px_44px_rgba(0,0,0,0.42)]"
          style={{ width, maxWidth: '100%', aspectRatio: String(stageRatio) }}
        >
          <VideoPlayer
            src={attachUrl(current.url)}
            poster={current.coverUrl ? attachUrl(current.coverUrl) : undefined}
            aspectRatio={stageRatio}
            title="生成视频"
            className="h-full"
          />
          <button
            type="button"
            onClick={() => void downloadVideoFile(current)}
            title="下载视频"
            aria-label="下载视频"
            className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-100 backdrop-blur transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Download className="size-4" />
          </button>
        </div>
      ) : (
        <div className="flex max-w-[380px] flex-col items-center px-6 text-center">
          <div className="mb-5 flex size-16 items-center justify-center rounded-2xl bg-(--color-surface-muted)">
            <Clapperboard className="size-7 text-(--color-text-secondary)" />
          </div>
          <p className="text-[15px] font-medium">生成第一段视频</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-(--color-text-secondary)">
            在左侧描述画面，选择时长和画幅，视频会在后台生成并自动回到这里。
          </p>
        </div>
      )}
    </div>
  )
}

function VideoHistory({
  generation,
}: {
  generation: VideoGenerationController
}) {
  const {
    history,
    current,
    setCurrent,
    removeHistory,
    clearHistory,
    downloadVideoFile,
  } = generation

  if (!history.length) return null

  return (
    <div className="shrink-0 border-t border-(--color-border) px-4 py-3 sm:px-6">
      <div className="mb-2 flex items-center justify-between text-[10.5px] text-(--color-text-secondary)">
        <span>最近生成 · {history.length}</span>
        <button
          type="button"
          onClick={() => void clearHistory()}
          className="flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
        >
          <Trash2 className="size-3" />
          清空
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {history.map((video) => {
          const active = current?.id === video.id
          return (
            <div
              key={video.id}
              className={`group relative w-[150px] shrink-0 overflow-hidden rounded-xl border transition-colors ${
                active
                  ? 'border-(--color-accent)/55 bg-(--color-accent)/8'
                  : 'border-(--color-border) bg-(--color-bg-secondary)'
              }`}
            >
              <button
                type="button"
                onClick={() => setCurrent(video)}
                onDoubleClick={() => void downloadVideoFile(video)}
                className="block w-full text-left"
              >
                <div className="flex h-16 items-center justify-center bg-(--color-surface-muted)">
                  {video.coverUrl ? (
                    <img
                      src={attachUrl(video.coverUrl)}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <Film className="size-5 text-(--color-text-secondary)" />
                  )}
                </div>
                <p className="line-clamp-1 px-2 pt-1.5 text-[11px]">
                  {video.prompt}
                </p>
                <p className="px-2 pb-1.5 pt-0.5 text-[9.5px] text-(--color-text-secondary)">
                  {video.aspectRatio} · {video.duration}s · {formatTime(video.createdAt)}
                </p>
              </button>
              <button
                type="button"
                onClick={() => removeHistory(video)}
                title="移除记录"
                aria-label="移除记录"
                className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-md bg-black/45 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/70 group-hover:opacity-100 focus:opacity-100"
              >
                <X className="size-3" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function VideoGenerationPage() {
  const generation = useVideoGeneration()

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-(--color-bg-primary) text-(--color-text-primary) md:flex-row md:overflow-hidden">
      <VideoPromptPanel generation={generation} />
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-(--color-bg-primary)">
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-(--color-border) px-4 sm:px-6">
          <div className="min-w-0 truncate text-[12.5px] text-(--color-text-secondary)">
            {generation.generating
              ? generation.task?.status === 'queued'
                ? '任务已提交，正在等待生成'
                : `后台生成中 · ${generation.task?.progress ?? 0}%`
              : generation.current
                ? '视频已生成，可播放、全屏或下载'
                : '视频生成工作台'}
          </div>
          {generation.current && !generation.generating && (
            <span className="shrink-0 text-[10.5px] tabular-nums text-(--color-text-secondary)">
              消耗 {generation.current.pointsConsumed} 积分
            </span>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-4 py-4 sm:px-6 sm:py-5">
          <VideoStage generation={generation} />
        </div>
        <VideoHistory generation={generation} />
      </main>
      {generation.confirmDialog.dialog}
    </div>
  )
}
