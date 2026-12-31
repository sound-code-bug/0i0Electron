import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SettingSelectOption {
  value: string
  label: string
  /** 第二行说明，用于会话这类需要附加信息的选项 */
  hint?: string
}

/**
 * 设置项里的下拉选择。
 *
 * 不用原生 <select>：Windows 下展开的列表是系统白底样式，字号、圆角、
 * 悬停高亮都不受主题控制，和设置页其余控件（SegmentedOptions / Switch）
 * 放在一起会突兀。这里用 Base UI 的 Select 自绘触发器与弹层。
 */
export default function SettingSelect({
  value,
  options,
  onChange,
  disabled = false,
  placeholder = '请选择',
  className,
}: {
  value: string
  options: SettingSelectOption[]
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
  className?: string
}) {
  const labelOf = (next: unknown) =>
    options.find((option) => option.value === next)?.label ?? placeholder

  return (
    <Select.Root
      value={value}
      onValueChange={(next) => onChange(String(next ?? ''))}
      disabled={disabled}
    >
      <Select.Trigger
        className={cn(
          'flex h-8 cursor-pointer items-center justify-between gap-2 rounded-full border border-transparent bg-(--settings-muted-surface) px-3.5 text-[12.5px] text-(--color-text-primary) outline-none transition-colors',
          'hover:bg-(--settings-hover) focus-visible:border-(--color-accent)/60 data-[popup-open]:border-(--color-accent)/60',
          'data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60',
          className,
        )}
      >
        <span className="min-w-0 truncate">
          <Select.Value>{(next) => labelOf(next)}</Select.Value>
        </span>
        <Select.Icon className="shrink-0 text-(--color-text-secondary)">
          <ChevronDown className="size-3.5" />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Positioner
          sideOffset={4}
          align="start"
          alignItemWithTrigger={false}
          className="z-[900] outline-none"
        >
          <Select.Popup
            className={cn(
              // 弹层用 surface-raised（主题里专给弹窗/下拉的浮起色）：
              // 设置卡片是 bg-secondary，同色会让下拉看起来"糊"在卡片上
              'max-h-72 w-max min-w-(--anchor-width) max-w-[380px] overflow-y-auto rounded-[14px] border border-(--settings-hairline) bg-(--color-surface-raised) p-1.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.28),0_2px_8px_-4px_rgba(0,0,0,0.12)] outline-none',
              'origin-(--transform-origin) transition-[transform,opacity] duration-100 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0',
            )}
          >
            {options.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-(--color-text-muted)">
                暂无可选项
              </div>
            ) : (
              options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-[9px] px-2.5 py-2 text-[12.5px] text-(--color-text-primary) outline-none transition-colors data-[highlighted]:bg-(--settings-hover) data-[selected]:text-(--color-accent-text)"
                >
                  <span className="min-w-0">
                    <Select.ItemText>
                      <span className="block truncate">{option.label}</span>
                    </Select.ItemText>
                    {option.hint ? (
                      <span className="mt-0.5 block truncate text-[10.5px] text-(--color-text-muted)">
                        {option.hint}
                      </span>
                    ) : null}
                  </span>
                  <Select.ItemIndicator className="shrink-0 text-(--color-accent)">
                    <Check className="size-3.5" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))
            )}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}
