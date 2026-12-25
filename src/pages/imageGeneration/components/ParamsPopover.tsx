import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { RATIOS, STYLES } from './constants'
import type { ImageGenerationController } from './useImageGeneration'

interface Props {
  open: boolean
  generation: ImageGenerationController
  onClose: () => void
}

const COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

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
 * 参数快捷弹层：卡片 + 分段条布局对齐参考稿，配色跟随应用主题变量，
 * 点击 chips 区域展开，可调画面比例、分辨率、风格与生成数量。
 */
export default function ParamsPopover({ open, generation, onClose }: Props) {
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
    quality,
    setQuality,
    tiers,
    style,
    setStyle,
    count,
    setCount,
  } = generation

  const trackClass = 'flex gap-1 rounded-xl bg-(--dlg-surface) p-1'
  const optionBase =
    'flex-1 cursor-pointer rounded-[10px] py-1.5 text-center text-[12px] transition-all duration-150'
  const optionActive =
    'bg-(--color-surface-raised) font-semibold text-(--dlg-text) shadow-[0_1px_4px_rgba(0,0,0,0.12)]'
  const optionIdle = 'text-(--dlg-text-muted) hover:text-(--dlg-text)'

  return (
    <div
      role="dialog"
      aria-label="生成参数"
      onClick={(event) => event.stopPropagation()}
      className={`absolute bottom-[calc(100%+10px)] left-0 z-40 max-h-[min(62vh,460px)] w-[min(460px,calc(100vw-72px))] origin-bottom-left overflow-y-auto rounded-2xl border border-(--dlg-border) bg-(--dlg-panel-solid) p-4 text-(--dlg-text) shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)] ${open
          ? 'animate-[params-pop-in_160ms_cubic-bezier(0.16,1,0.3,1)_both]'
          : 'pointer-events-none animate-[params-pop-out_150ms_ease-in_both]'
        }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] font-semibold text-(--dlg-text)">生成参数</span>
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

      {/* 画面比例 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">画面比例</div>
        <div className={trackClass}>
          {RATIOS.map((item) => {
            const active = ratio === item.value
            const size = shapeSize(item.w, item.h)
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setRatio(item.value)}
                className={`flex flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] py-2 text-[11.5px] transition-all duration-150 ${active ? optionActive : optionIdle
                  }`}
              >
                <span
                  aria-hidden
                  className={`inline-block rounded-[3px] border-[1.5px] ${active ? 'border-(--dlg-text)' : 'border-(--dlg-text-faint)'
                    }`}
                  style={size}
                />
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
          {tiers.length === 0 ? (
            <div className="flex-1 py-1.5 text-center text-[12px] text-(--dlg-text-muted)">
              价格加载中…
            </div>
          ) : (
            tiers.map((item) => {
              const active = quality === item.key
              const disabled = item.available === false
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => setQuality(item.key)}
                  title={
                    disabled
                      ? `当前模型不支持 ${item.label}`
                      : `${item.label} 画质`
                  }
                  className={`${optionBase} ${disabled
                      ? 'cursor-not-allowed opacity-40'
                      : active
                        ? optionActive
                        : optionIdle
                    }`}
                >
                  {item.label}
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* 风格 */}
      <div className="mb-4">
        <div className="mb-2 text-[12px] font-medium text-(--dlg-text-mid)">风格</div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-(--dlg-surface) p-1">
          {STYLES.map((item) => {
            const active = style === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setStyle(item.value)}
                className={`${optionBase} ${active ? optionActive : optionIdle
                  }`}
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
          {COUNT_OPTIONS.map((value) => {
            const active = count === value
            return (
              <button
                key={value}
                type="button"
                onClick={() => setCount(value)}
                className={`${optionBase} ${active ? optionActive : optionIdle
                  }`}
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
