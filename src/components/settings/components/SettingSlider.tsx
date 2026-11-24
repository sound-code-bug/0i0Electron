import { Slider } from '@base-ui/react/slider'
import { cn } from '@/lib/utils'

/**
 * 设置项里的滑杆。
 *
 * 原生 <input type="range"> 只有 `accent-color` 能改，轨道粗细、滑块尺寸、
 * 焦点环都是系统绘制，深色主题下尤其违和。改用 Base UI 的 Slider：
 * 轨道/已选段/滑块全部由主题变量绘制，键盘与无障碍行为保持不变。
 */
export default function SettingSlider({
  value,
  min = 0,
  max = 1,
  step = 0.1,
  onChange,
  disabled = false,
  className,
  ariaLabel,
}: {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  return (
    <Slider.Root
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => onChange(next)}
      className={cn('w-32 select-none', className)}
    >
      {/* Control 必须是定位上下文：滑块相对它做 top:50% / 左侧百分比定位 */}
      <Slider.Control
        className={cn(
          'relative flex h-5 w-full touch-none items-center',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        )}
      >
        <Slider.Track className="h-1 w-full rounded-full bg-(--color-border)">
          <Slider.Indicator className="h-full rounded-full bg-(--color-accent)" />
        </Slider.Track>
        {/* 滑块是 Control 的兄弟节点，不能塞进 Track（base-ui 的结构约定） */}
        <Slider.Thumb
          aria-label={ariaLabel}
          className={cn(
            'size-3.5 rounded-full border-2 border-(--color-accent) bg-(--color-bg-secondary) shadow-sm outline-none transition-[box-shadow,transform]',
            'hover:scale-110 focus-visible:ring-3 focus-visible:ring-(--color-accent)/25 data-[dragging]:scale-110 data-[dragging]:ring-3 data-[dragging]:ring-(--color-accent)/20',
          )}
        />
      </Slider.Control>
    </Slider.Root>
  )
}
