import { useEffect, useRef, useState } from 'react'
import { Check, Download, PencilLine, Trash2 } from 'lucide-react'
import type { GeneratedImage } from './types'

interface Props {
  images: GeneratedImage[]
  currentId?: string
  loading: boolean
  onSelect: (image: GeneratedImage) => void
  onDownload: (image: GeneratedImage) => void
  onEdit: (image: GeneratedImage) => void
  onDelete: (image: GeneratedImage) => void
}

/** 缩略图尺寸：够看清构图，又不至于挤掉舞台高度 */
const THUMB_W = 84
const THUMB_H = 60
const SKELETON_COUNT = 8

/**
 * 底部横向历史带。
 *
 * 纵向滚轮直接转成横向滚动（鼠标不用按住 Shift），当前图切换后
 * 会自动滚到中间，两侧按可滚动状态渐隐。
 */
export default function HistoryStrip({
  images,
  currentId,
  loading,
  onSelect,
  onDownload,
  onEdit,
  onDelete,
}: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ left: false, right: false })

  // 当前图换掉后把对应缩略图带进视野
  useEffect(() => {
    const scroller = scrollerRef.current
    const active = activeRef.current
    if (!scroller || !active) return
    if (scroller.scrollWidth <= scroller.clientWidth) return
    const left = active.offsetLeft - (scroller.clientWidth - active.clientWidth) / 2
    scroller.scrollTo({ left: Math.max(0, left), behavior: 'smooth' })
  }, [currentId, images.length])

  // 两侧渐隐的状态跟随滚动与尺寸变化
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    const update = () =>
      setEdge({
        left: scroller.scrollLeft > 2,
        right: scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2,
      })

    update()
    scroller.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [images.length, loading])

  // React 的 onWheel 是 passive 的，preventDefault 无效，必须挂原生监听
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return

    const handleWheel = (event: WheelEvent) => {
      if (scroller.scrollWidth <= scroller.clientWidth) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      scroller.scrollLeft += event.deltaY
    }

    scroller.addEventListener('wheel', handleWheel, { passive: false })
    return () => scroller.removeEventListener('wheel', handleWheel)
  }, [])

  return (
    <section className="relative flex shrink-0 items-center gap-3 border-t border-(--color-border) px-4 py-3 sm:px-6">
      <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-(--color-text-secondary)/70">
        历史
      </span>

      <div className="relative min-w-0 flex-1">
        <div ref={scrollerRef} className="scrollbar-none flex gap-2 overflow-x-auto">
          {loading &&
            Array.from({ length: SKELETON_COUNT }).map((_, index) => (
              <div
                key={`skeleton-${index}`}
                className="shrink-0 animate-pulse rounded-lg border border-(--color-border) bg-(--color-bg-secondary)"
                style={{ width: THUMB_W, height: THUMB_H }}
              />
            ))}

          {!loading &&
            images.map((image) => {
              const active = image.id === currentId
              return (
                <div
                  key={image.id}
                  ref={active ? activeRef : undefined}
                  className="group relative shrink-0"
                  style={{ width: THUMB_W, height: THUMB_H }}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(image)}
                    title={image.prompt}
                    className={`block size-full overflow-hidden rounded-lg border transition-all ${
                      active
                        ? 'border-(--color-accent) shadow-[0_0_0_2px_color-mix(in_srgb,var(--color-accent)_45%,transparent)]'
                        : 'border-(--color-border) hover:border-(--color-accent)/45'
                    }`}
                  >
                    <img
                      src={image.url}
                      alt=""
                      className={`size-full object-cover transition-transform duration-500 ${
                        active ? '' : 'group-hover:scale-[1.06]'
                      }`}
                      onError={() =>
                        console.error('[image-generation] 历史图片加载失败', image.url)
                      }
                    />
                  </button>

                  {active && (
                    <span className="pointer-events-none absolute right-1 top-1 flex size-3.5 items-center justify-center rounded-full bg-(--color-accent) text-(--color-accent-fg)">
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                  )}

                  {/* 操作浮层：与选择按钮同级，避免 button 嵌套 button */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 rounded-b-lg bg-gradient-to-t from-black/75 to-transparent p-1 pb-1.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onDownload(image)}
                      title="下载"
                      className="flex size-[18px] items-center justify-center rounded bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/30"
                    >
                      <Download className="size-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit(image)}
                      title="修改"
                      className="flex size-[18px] items-center justify-center rounded bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/30"
                    >
                      <PencilLine className="size-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(image)}
                      title="删除"
                      className="flex size-[18px] items-center justify-center rounded bg-white/15 text-white backdrop-blur transition-colors hover:bg-red-500/80"
                    >
                      <Trash2 className="size-2.5" />
                    </button>
                  </div>
                </div>
              )
            })}
        </div>

        {edge.left && (
          <div className="pointer-events-none absolute inset-y-0 -left-1 w-10 bg-gradient-to-r from-[var(--color-bg-primary)] from-35% to-transparent" />
        )}
        {edge.right && (
          <div className="pointer-events-none absolute inset-y-0 -right-1 w-10 bg-gradient-to-l from-[var(--color-bg-primary)] from-35% to-transparent" />
        )}
      </div>
    </section>
  )
}
