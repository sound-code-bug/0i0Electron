import { useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'

import type { FallbackChoice } from '../utils/fallback-choice'

/**
 * 模型把选项写在正文里时，兜底渲染成可点的选择列表。
 *
 * 版式与输入区的「更多」「权限」下拉完全一致（同圆角、同描边、同内边距、同行高），
 * 只把主色换成紫色，和绿色的操作色区分开——一眼能看出这里是「选一个」而不是「按一个」。
 * 它只出现在最后一条 AI 消息上，所以位置天然贴着输入框。
 */
export default function FallbackChoiceCard({
  choice,
  onSelect,
}: {
  choice: FallbackChoice
  onSelect: (text: string) => void
}) {
  const [customText, setCustomText] = useState('')
  const [sent, setSent] = useState(false)

  const select = (text: string) => {
    const value = text.trim()
    if (!value || sent) return
    setSent(true)
    onSelect(value)
  }

  return (
    <div
      data-fallback-choice
      className="w-full max-w-[560px] overflow-hidden rounded-xl border border-(--dlg-border) bg-(--dlg-panel) p-1 shadow-xl backdrop-blur-xl"
    >
      <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-[0.16em] text-violet-500 dark:text-violet-400">
        <Sparkles className="size-3" strokeWidth={2} aria-hidden="true" />
        <span>需要你决定</span>
      </div>

      <div className="px-2.5 pb-1.5 text-[13px] font-medium leading-relaxed text-(--dlg-text)">
        {choice.title}
      </div>

      {choice.options.map((option, index) => (
        <button
          key={`${option.id}-${option.label}`}
          type="button"
          disabled={sent}
          onClick={() =>
            select(
              `我选择 ${option.label}${
                option.description ? `：${option.description}` : ''
              }`,
            )
          }
          className="group flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors outline-none hover:bg-violet-500/10 focus-visible:ring-2 focus-visible:ring-violet-500/35 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border border-(--dlg-border) text-[10px] tabular-nums text-violet-500 dark:text-violet-400">
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium leading-relaxed text-(--dlg-text)">
              {option.label}
            </span>
            {option.description && (
              <span className="mt-0.5 block text-[11px] leading-relaxed text-(--dlg-text-muted)">
                {option.description}
              </span>
            )}
          </span>
          <ChevronRight
            className="mt-0.5 size-3.5 shrink-0 text-violet-500/70 transition-transform group-hover:translate-x-0.5 dark:text-violet-400/70"
            strokeWidth={1.8}
            aria-hidden="true"
          />
        </button>
      ))}

      <form
        className="mt-1 flex items-center gap-1.5 border-t border-(--dlg-border) px-2 pt-1.5 pb-0.5"
        onSubmit={(event) => {
          event.preventDefault()
          select(customText)
        }}
      >
        <input
          value={customText}
          disabled={sent}
          onChange={(event) => setCustomText(event.target.value)}
          placeholder="或者输入自定义方案…"
          className="h-7 min-w-0 flex-1 bg-transparent px-1 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={sent || !customText.trim()}
          className="h-7 shrink-0 rounded-md px-2 text-[11px] text-violet-500 transition-colors hover:bg-violet-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-violet-400"
        >
          继续
        </button>
      </form>
    </div>
  )
}
