import { useEffect, useRef, useState } from 'react'

/** 倒计时 hook：返回剩余秒数（0 表示结束）与启动函数 */
export function useCountdown(): [number, (seconds: number) => void] {
  const [left, setLeft] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [])

  const start = (seconds: number) => {
    if (timerRef.current) clearInterval(timerRef.current)
    setLeft(seconds)
    timerRef.current = setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current)
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }

  return [left, start]
}
