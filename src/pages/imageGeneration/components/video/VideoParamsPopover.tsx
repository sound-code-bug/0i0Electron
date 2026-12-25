import { useEffect, useState } from 'react'
import { ChevronRight, Sparkles, X } from 'lucide-react'
import type { VideoGenerationController } from './useVideoGeneration'
import {
  VIDEO_COUNTS,
  VIDEO_DURATIONS,
  VIDEO_FORMATS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
  type VideoRatio,
  type VideoResolution,
} from './constants'

interface Props {
  open: boolean
  generation: VideoGenerationController
  onClose: () => void
}

/** 卸载前保留退出动画时长，与 GenerationStyles 中的 params-pop-out 对齐 */
const EXIT_DURATION = 150

const shapeSize = (w: number, h: number) => {
  const max = 15
  const scale = max / Math.max(w, h)
  return {
    width: Math.round(w * scale),
    height: Math.round(h * scale),
  }
}

/**
 * 视频参数快捷弹层：版式对齐图三，配色全部跟随主题变量；
 * 点击底部参数 chips 展开，可调比例、分辨率、格式、时长、声音与数量。
 */
export default function VideoParamsPopover({ open, generation, onClose }: Props) {
  const [render, setRender] = useState(open)

  useEffect(() => {
    if (open) {
      setRender(true)
      return
    }
    const timer = window.setTimeout(() => setRender(false), EXIT_DURATION)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!render) return null

  const {
    ratio,
    setRatio,
    resolution,
    setResolution,
    format,
    setFormat,
    duration,
    setDuration,
    durationMode,
    setDurationMode,
    soundOn,
    setSoundOn,
    count,
    setCount,
    reference,
    supportedResolutions,
    supportedRatios,
    supportedDurations,
  } = generation

  const trackClass = 'flex gap-1 rounded-xl bg-(--dlg-surface) p-1'
  const optionBase =
    'flex-1 cursor-pointer rounded-[10px] py-1.5 text-center text-[12px] transition-all duration-150'
  const optionActive =
    'bg-(--color-surface-raised) font-semibold text-(--dlg-text) shadow-[0_1px_4px_rgba(0,0,0,0.12)]'
  const optionIdle = 'text-(--dlg-text-muted) hover:text-(--dlg-text)'

  const ratioDisabled = (value: VideoRatio) =>
    Boolean(reference) ||
    (value !== 'auto' &&
      supportedRatios.length > 0 &&
      !supportedRatios.includes(value))

  const resolutionDisabled = (value: string) =>
    value === '4k' ||
    (supportedResolutions.length > 0 &&
      !supportedResolutions.includes(value as VideoResolution))

  const durationDisabled = (value: number) =>
    supportedDurations.length > 0 && !supportedDurations.includes(value)

  return (
    <div
      role="dialog"
      aria-label="视频生成参数"
      onClick={(event) => event.stopPropagation()}
      className={`absolute bottom-[calc(100%+10px)] left-0 z-40 max-h-[min(66vh,480px)] w-[min(480px,calc(100vw-72px))] origin-bottom-left overflow-y-auto rounded-2xl border border-(--dlg-border) bg-(--dlg-panel-solid) p-4 text-(--dlg-text) shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)] ${
        open
          ? 'animate-[params-pop-in_160ms_cubic-bezier(0.16,1,0.3,1)_both]'
          : 'pointer-events-none animate-[params-pop-out_150ms_ease-in_both]'
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] font-semibold text-(--dlg-text)">视频参数</span>
        <button
          type="button"
          onClick={onClose}
          title="关闭"
          aria-label="关闭参数面板"
          className="flex size-6 cursor-pointer items-center justify-center rounded-md text-(--dlg-text-muted) transition-colors hover:bg-(--dlg-hover) hover:text-(--dlg-text)"
        >
          <X className="size-3.5" />
        </button>
      </div>

      {/* 视频比例 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">视频比例</div>
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-(--dlg-surface) p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {VIDEO_RATIOS.map((item) => {
            const active = ratio === item.value
            const disabled = ratioDisabled(item.value)
            const size = shapeSize(item.w, item.h)
            return (
              <button
                key={item.value}
                type="button"
                disabled={disabled}
                onClick={() => setRatio(item.value)}
                title={
                  reference
                    ? '已选择参考内容，画幅跟随参考图'
                    : disabled
                      ? `当前模型不支持 ${item.label} 比例`
                      : `${item.label} 比例`
                }
                className={`flex min-w-[52px] flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] py-2 text-[11.5px] transition-all duration-150 ${
                  disabled
                    ? 'cursor-not-allowed opacity-40'
                    : active
                      ? optionActive
                      : optionIdle
                }`}
              >
                {item.value === 'auto' ? (
                  <span
                    aria-hidden
                    className={`flex items-center justify-center rounded-[3px] border-[1.5px] ${
                      active
                        ? 'border-(--dlg-text) text-(--dlg-text)'
                        : 'border-(--dlg-text-faint) text-(--dlg-text-faint)'
                    }`}
                    style={size}
                  >
                    <Sparkles className="size-2.5" />
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className={`inline-block rounded-[3px] border-[1.5px] ${
                      active
                        ? 'border-(--dlg-text)'
                        : 'border-(--dlg-text-faint)'
                    }`}
                    style={size}
                  />
                )}
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 分辨率 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">分辨率</div>
        <div className={trackClass}>
          {VIDEO_RESOLUTIONS.map((item) => {
            const active = resolution === item.value
            const disabled = resolutionDisabled(item.value)
            return (
              <button
                key={item.value}
                type="button"
                disabled={disabled}
                onClick={() =>
                  setResolution(item.value as VideoResolution)
                }
                title={
                  disabled
                    ? `当前模型暂不支持 ${item.label}`
                    : `${item.label} 分辨率`
                }
                className={`${optionBase} ${
                  disabled
                    ? 'cursor-not-allowed text-(--dlg-text-faint) underline decoration-dotted underline-offset-4 opacity-60'
                    : active
                      ? optionActive
                      : optionIdle
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 视频格式 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">视频格式</div>
        <div className={trackClass}>
          {VIDEO_FORMATS.map((item) => {
            const active = format === item.value
            const disabled = item.value === 'mov'
            return (
              <button
                key={item.value}
                type="button"
                disabled={disabled}
                onClick={() => setFormat(item.value)}
                title={
                  disabled ? '当前暂仅支持输出 MP4 格式' : `${item.label} 格式`
                }
                className={`${optionBase} ${
                  disabled
                    ? 'cursor-not-allowed text-(--dlg-text-faint) underline decoration-dotted underline-offset-4 opacity-60'
                    : active
                      ? optionActive
                      : optionIdle
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 视频时长 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">视频时长</div>
        <div className={`${trackClass} mb-2`}>
          {(
            [
              { label: '按秒数', value: 'seconds' },
              { label: '智能时长', value: 'auto' },
            ] as const
          ).map((item) => {
            const active = durationMode === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setDurationMode(item.value)}
                className={`${optionBase} ${active ? optionActive : optionIdle}`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
        {durationMode === 'seconds' && (
          <div className="relative flex items-center">
            <div className="flex flex-1 gap-1 overflow-x-auto rounded-xl bg-(--dlg-surface) p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {VIDEO_DURATIONS.map((value) => {
                const active = duration === value
                const disabled = durationDisabled(value)
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={disabled}
                    onClick={() => setDuration(value)}
                    title={
                      disabled
                        ? `当前模型不支持 ${value} 秒`
                        : `${value} 秒`
                    }
                    className={`min-w-[42px] cursor-pointer rounded-[10px] px-1 py-1.5 text-center text-[12px] transition-all duration-150 ${
                      disabled
                        ? 'cursor-not-allowed text-(--dlg-text-faint) opacity-45'
                        : active
                          ? optionActive
                          : optionIdle
                    }`}
                  >
                    {value}s
                  </button>
                )
              })}
            </div>
            <ChevronRight className="size-3.5 shrink-0 text-(--dlg-text-faint)" />
          </div>
        )}
      </div>

      {/* 输出声音 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">输出声音</div>
        <div className={trackClass}>
          {[
            { label: '开', value: true },
            { label: '关', value: false },
          ].map((item) => {
            const active = soundOn === item.value
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => setSoundOn(item.value)}
                className={`${optionBase} ${active ? optionActive : optionIdle}`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 选择生成数量 */}
      <div>
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">
          选择生成数量
        </div>
        <div className={trackClass}>
          {VIDEO_COUNTS.map((value) => {
            const active = count === value
            return (
              <button
                key={value}
                type="button"
                onClick={() => setCount(value)}
                className={`${optionBase} ${active ? optionActive : optionIdle}`}
              >
                {value}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
