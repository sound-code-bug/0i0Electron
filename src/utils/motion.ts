/** 同时尊重系统设置和项目内的“减弱动效”开关。 */
export function shouldReduceMotion(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.classList.contains('reduce-motion')
  )
}
