import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 消息列表自动滚动 Hook。
 *
 * - 持有滚动容器（ScrollArea viewport）的 ref
 * - 默认开启自动滚动，开启时内容变化自动置底
 * - 对外暴露 toggle / scrollToBottom，供页面或用户开关控制
 */
export function useAutoScroll(deps: unknown[] = []) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)

  const scrollToBottom = useCallback(() => {
    const el = viewportRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])

  useEffect(() => {
    if (!autoScroll) return
    // rAF 合并：同一帧内的多次内容变化只滚动一次，
    // 避免流式高频更新每次都触发同步布局（scrollTop 读写强制 layout）
    let rafId = 0
    const scroll = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(scrollToBottom)
    }
    scroll()
    return () => cancelAnimationFrame(rafId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, autoScroll])

  return { viewportRef, autoScroll, setAutoScroll, scrollToBottom }
}
