import { fitBox, ratioToNumber, useElementSize } from './useElementSize'

interface Props {
  /** 画面比例，让骨架框和真实生成结果保持同样的形状 */
  ratio?: string
}

/**
 * 舞台骨架屏。
 *
 * 只占预览舞台，形状与真实图片完全一致（按当前比例内接），
 * 下方留出和信息条等高的空位，加载完成后不产生跳动。
 */
export default function PreviewSkeleton({ ratio = '4:3' }: Props) {
  const { ref, size } = useElementSize()
  const box = fitBox(size, ratioToNumber(ratio))

  return (
    <div
      className="flex h-full w-full min-h-0 flex-col"
      aria-busy="true"
      aria-label="正在加载生成记录"
    >
      <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center">
        <div
          className="relative animate-pulse overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)"
          style={{ width: box.w, height: box.h }}
        >
          <div className="absolute inset-0 bg-(--color-surface-muted)/40" />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="size-10 rounded-full bg-(--color-border)/40" />
          </div>
        </div>
      </div>

      <div className="mt-3 flex h-[70px] shrink-0 flex-col items-center gap-2 pt-1">
        <div className="h-2.5 w-2/5 animate-pulse rounded bg-(--color-border)/40" />
        <div className="h-2.5 w-1/4 animate-pulse rounded bg-(--color-border)/30" />
      </div>
    </div>
  )
}
