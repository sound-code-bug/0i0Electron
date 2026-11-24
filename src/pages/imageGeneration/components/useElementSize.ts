import { useLayoutEffect, useRef, useState } from 'react'

export interface BoxSize {
  w: number
  h: number
}

/**
 * 量出容器内容区的像素尺寸。
 *
 * 预览区要「按比例贴满可用空间」，纯 CSS 做不干净：
 * aspect-ratio 配上 max-width / max-height 会被强制撑成非等比，
 * 而 max-h-full 靠百分比解析，父级高度是 auto 时直接失效。
 * 所以这里直接读真实尺寸，交给调用方算像素方框。
 */
export function useElementSize(fallback: BoxSize = { w: 640, h: 420 }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<BoxSize>(fallback)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return

    const measure = () => {
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      setSize((prev) =>
        Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
          ? prev
          : { w: Math.round(rect.width), h: Math.round(rect.height) },
      )
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return { ref, size }
}

/** 在 w×h 的空间里，按 ar 比例内接出最大的方框（骨架 / 生成中都靠它对齐真实图位） */
export function fitBox({ w, h }: BoxSize, ar: number): BoxSize {
  if (!w || !h || !ar) return { w, h }
  const width = Math.min(w, h * ar)
  return { w: Math.round(width), h: Math.round(width / ar) }
}

/** 把 "4:3" 这类比例串转成数值，非法值退回 4/3 */
export function ratioToNumber(ratio?: string): number {
  const [w, h] = (ratio ?? '').split(':').map(Number)
  return w > 0 && h > 0 ? w / h : 4 / 3
}
