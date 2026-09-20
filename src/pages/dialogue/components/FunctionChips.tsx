import type { FunctionChip } from '../types'

interface FunctionChipsProps {
  chips: FunctionChip[]
  /** 回复进行中：禁用切换 */
  disabled?: boolean
}

/**
 * 对话功能开关标签组。
 * 点击切换开/关，开启时高亮 accent 样式；回复进行中整体禁用。
 */
export default function FunctionChips({ chips, disabled = false }: FunctionChipsProps) {
  return (
    <ul className="flex flex-nowrap items-center gap-2 overflow-x-auto">
      {chips.map(({ key, label, active, onClick }) => (
        <li
          key={key}
          onClick={() => {
            if (!disabled) onClick()
          }}
          className={`shrink-0 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors select-none ${
            disabled ? 'pointer-events-none opacity-50' : ''
          } ${
            active
              ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
              : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:text-(--color-accent)'
          }`}
        >
          {label}
        </li>
      ))}
    </ul>
  )
}
