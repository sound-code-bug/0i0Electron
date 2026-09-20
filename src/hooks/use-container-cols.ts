import { useCallback, useEffect, useRef, useState } from 'react'

const CARD_WIDTH = 200
const MIN_CARD_WIDTH = 128
const GAP = 16
/** 宽屏时一行显示的目标卡片数 */
const TARGET_COLS = 7

export function useContainerCols() {
  const observerRef = useRef<ResizeObserver | null>(null)
  const [cols, setCols] = useState(1)

  /**
   * 用 callback ref 而非 useRef + useLayoutEffect：
   * 网格容器可能在首次渲染后才挂载（如加载完成后才由骨架屏切到真实内容），
   * 依赖 [] 的 effect 只在首次执行，此时拿不到元素会导致 ResizeObserver 永不绑定、列数卡在 1。
   */
  const ref = useCallback((el: HTMLDivElement | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!el) return

    // ResizeObserver 首次 observe 会立即回调一次，故无需额外手动测量，
    // 也避免 clientWidth（含 padding）与 contentRect.width（不含 padding）混用导致的偏差
    observerRef.current = new ResizeObserver(([entry]) => {
      if (!entry) return
      const width = entry.contentRect.width
      if (width <= 0) return

      // 容器越窄，卡片目标宽度越小（下限 128px），保证卡片随视口缩放
      const targetCard = Math.max(
        MIN_CARD_WIDTH,
        Math.min(CARD_WIDTH, (width + GAP) / TARGET_COLS - GAP),
      )

      const next = Math.max(1, Math.floor((width + GAP) / (targetCard + GAP)))
      setCols(prev => (prev === next ? prev : next))
    })

    observerRef.current.observe(el)
  }, [])

  // 组件卸载时断开监听
  useEffect(() => () => observerRef.current?.disconnect(), [])

  return { ref, cols }
}
