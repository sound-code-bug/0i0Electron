import { Sparkles } from 'lucide-react'
import { fitBox, ratioToNumber, useElementSize } from './useElementSize'

interface Props {
  ratio: string
  count: number
}

/**
 * 生成中的占位框：几何与最终图片一致，出图时画面不会换尺寸。
 */
export default function GeneratingState({ ratio, count }: Props) {
  const { ref, size } = useElementSize()
  const box = fitBox(size, ratioToNumber(ratio))

  return (
    <div className="flex h-full w-full min-h-0 flex-col">
      <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center">
        <div
          className="relative overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)"
          style={{ width: box.w, height: box.h }}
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

      <div className="mt-3 h-[70px] shrink-0" />
    </div>
  )
}
