import { Sparkles } from 'lucide-react'
import { RATIOS } from './constants'

interface Props {
  ratio: string
  count: number
}

export default function GeneratingState({ ratio, count }: Props) {
  const item = RATIOS.find((option) => option.value === ratio)
  const aspectRatio = item ? `${item.w} / ${item.h}` : '4 / 3'

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center">
      <div
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)"
        style={{ aspectRatio }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.04) 50%, transparent 100%)',
            backgroundSize: '400px 100%',
            animation: 'shimmer 1.6s infinite linear',
          }}
        />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-full bg-(--color-accent)/15">
            <Sparkles className="size-5 animate-pulse text-(--color-accent)" />
          </div>
          <p className="text-[12.5px] font-medium">正在生成…</p>
          <p className="text-[11px] text-(--color-text-secondary)">
            预计 3~5 秒 · {count} 张
          </p>
        </div>
      </div>
    </div>
  )
}
