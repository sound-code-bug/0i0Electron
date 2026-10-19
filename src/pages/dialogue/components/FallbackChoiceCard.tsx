import { useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'

import type { FallbackChoice } from '../utils/fallback-choice'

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
    <div className="w-full max-w-[560px]" data-fallback-choice>
      <div className="mb-1.5 flex items-center gap-2 px-1 text-[10px] uppercase tracking-[0.18em] text-(--dlg-text-faint)">
        <span className="h-px w-5 bg-(--dlg-accent-text)/50" />
        <Sparkles className="size-3.5 text-(--dlg-accent-text)" />
        <span>需要你决定</span>
      </div>

      <div className="px-1 text-[13px] font-medium text-(--dlg-text)">
        {choice.title}
      </div>

      <div className="mt-2 overflow-hidden rounded-xl bg-(--dlg-surface)/40">
        <div className="divide-y divide-(--dlg-border-soft)">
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
              className="group flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-(--dlg-hover) disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-(--dlg-border) text-[10px] tabular-nums text-(--dlg-text-faint)">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium text-(--dlg-text)">
                  {option.label}
                </span>
                {option.description && (
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-(--dlg-text-muted)">
                    {option.description}
                  </span>
                )}
              </span>
              <ChevronRight className="size-3.5 shrink-0 text-(--dlg-text-faint) transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>
      </div>

      <form
        className="mt-2 flex items-center gap-2"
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
          className="h-8 min-w-0 flex-1 rounded-lg border border-(--dlg-border) bg-(--dlg-bg) px-2.5 text-[12px] text-(--dlg-text) outline-none placeholder:text-(--dlg-text-faint) focus:border-(--dlg-accent-text) disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={sent || !customText.trim()}
          className="h-8 shrink-0 rounded-lg border border-(--dlg-border) px-2.5 text-[12px] text-(--dlg-text) transition-colors hover:border-(--dlg-accent-text)/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          继续
        </button>
      </form>
    </div>
  )
}
