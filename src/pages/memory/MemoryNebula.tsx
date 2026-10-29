import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'

/** 星图里的一颗「记忆星」 */
export interface NebulaStar {
  id: string
  importance: number
}

interface MemoryNebulaProps {
  stars: NebulaStar[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  theme: 'dark' | 'light'
  /** 核心（角色）的文字兜底，用于无障碍读屏 */
  coreLabel: string
  coreAvatar?: string
}

interface StarLayout {
  id: string
  importance: number
  x: number
  y: number
  radius: number
  color: string
  phase: number
}

interface DustParticle {
  x: number
  y: number
  r: number
  color: string
  alpha: number
}

const STAR_COLORS: Record<number, string> = {
  1: '#38bdf8',
  2: '#38bdf8',
  3: '#a78bfa',
  4: '#f59e0b',
  5: '#fb7185',
}

function starColor(importance: number): string {
  return STAR_COLORS[Math.min(5, Math.max(1, Math.round(importance)))] ?? '#a78bfa'
}

/** 稳定伪随机：同一份数据每次布局一致，不会乱跳 */
function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(random: () => number): number {
  let u = 0
  let v = 0
  while (u === 0) u = random()
  while (v === 0) v = random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/**
 * 二维高斯布局：记忆不是等距绕圈，而是按概率密度散开。
 * 越重要的记忆分布越靠内（σ 更小），另有一小撮离群点被甩到外围，
 * 叠在一起才像星云，而不是行星轨道。
 */
function layoutStars(stars: NebulaStar[], baseRadius: number): StarLayout[] {
  const random = mulberry32(20261029)
  return stars.map((star, index) => {
    const importance = Math.max(1, Math.min(5, star.importance || 1))
    const spread = baseRadius * (1.35 - importance * 0.13)
    const outlier = random() < 0.14
    const sigma = outlier ? spread * (2.1 + random() * 1.4) : spread
    return {
      id: star.id,
      importance,
      x: gaussian(random) * sigma,
      y: gaussian(random) * sigma * (0.72 + random() * 0.4),
      radius: 2.6 + importance * 1.35,
      color: starColor(importance),
      phase: (index / Math.max(1, stars.length)) * Math.PI * 2 + random() * 0.8,
    }
  })
}

/**
 * 尘埃：参考「Obsidian 星云图」的做法——
 * 一大团近圆形的密尘（上万颗极小的点，中心密、边缘稀），
 * 再在每颗记忆星周围叠一圈同色浓雾。
 */
function buildDust(stars: StarLayout[]): {
  particles: DustParticle[]
  cloudRadius: number
} {
  const random = mulberry32(77213)
  const dust: DustParticle[] = []

  const extent = stars.reduce(
    (max, star) => Math.max(max, Math.hypot(star.x, star.y)),
    0,
  )
  const cloudRadius = Math.max(260, extent * 1.55)

  // ① 主体：径向概率密度 r ∝ U^0.6，中心密、边缘稀，压扁成椭圆
  const CLOUD_COUNT = 16000
  for (let i = 0; i < CLOUD_COUNT; i += 1) {
    const angle = random() * Math.PI * 2
    const distance = cloudRadius * Math.pow(random(), 0.62)
    const roll = random()
    const color =
      roll > 0.94 ? '#6ee7b7' : roll > 0.86 ? '#7dd3fc' : '#e2e8f0'
    dust.push({
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance * 0.86,
      r: 0.22 + random() * 0.8,
      color,
      alpha:
        (0.035 + random() * 0.16) * (1 - (distance / cloudRadius) * 0.65),
    })
  }

  // ② 记忆星周围的局部彩雾，让亮点有「星云包裹」的层次
  for (const star of stars) {
    const count = 320 + star.importance * 180
    const sigma = 16 + star.importance * 8
    for (let i = 0; i < count; i += 1) {
      dust.push({
        x: star.x + gaussian(random) * sigma,
        y: star.y + gaussian(random) * sigma,
        r: 0.3 + random() * 1.1,
        color: star.color,
        alpha: 0.05 + random() * 0.13,
      })
    }
  }

  return { particles: dust, cloudRadius }
}

export default function MemoryNebula({
  stars,
  selectedId,
  onSelect,
  theme,
  coreLabel,
  coreAvatar,
}: MemoryNebulaProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dustCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const sizeRef = useRef({ width: 900, height: 700 })
  const viewRef = useRef({ zoom: 1, x: 0, y: 0 })
  const dragRef = useRef({ active: false, sx: 0, sy: 0, ox: 0, oy: 0, moved: false })

  const [zoomPercent, setZoomPercent] = useState(100)
  const [hovered, setHovered] = useState<string | null>(null)

  const layout = useMemo(
    () => layoutStars(stars, Math.max(120, Math.min(260, 90 + stars.length * 6))),
    [stars],
  )
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const hoveredRef = useRef(hovered)
  hoveredRef.current = hovered
  const themeRef = useRef(theme)
  themeRef.current = theme

  /** 预渲染尘埃层（静态，避免每帧画几千个粒子） */
  const rebuildDust = useCallback(() => {
    const { width, height } = sizeRef.current
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(width * dpr))
    canvas.height = Math.max(1, Math.floor(height * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.translate(width / 2, height / 2)

    const { particles, cloudRadius } = buildDust(layoutRef.current)
    const light = themeRef.current === 'light'

    // 云气底：几团极淡的大渐变，撑出「星云有体积」的错觉
    if (!light) {
      const haze = ctx.createRadialGradient(
        -cloudRadius * 0.12,
        cloudRadius * 0.06,
        0,
        0,
        0,
        cloudRadius * 1.05,
      )
      haze.addColorStop(0, 'rgba(45,212,191,0.10)')
      haze.addColorStop(0.45, 'rgba(56,189,248,0.05)')
      haze.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = haze
      ctx.beginPath()
      ctx.arc(0, 0, cloudRadius * 1.05, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'
    for (const particle of particles) {
      ctx.beginPath()
      ctx.fillStyle = light ? '#64748b' : particle.color
      ctx.globalAlpha = light ? particle.alpha * 0.55 : particle.alpha
      ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    dustCanvasRef.current = canvas
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new ResizeObserver(() => {
      sizeRef.current = {
        width: host.clientWidth,
        height: host.clientHeight,
      }
      rebuildDust()
    })
    observer.observe(host)
    sizeRef.current = { width: host.clientWidth, height: host.clientHeight }
    rebuildDust()
    return () => observer.disconnect()
  }, [rebuildDust])

  useEffect(() => {
    rebuildDust()
  }, [layout, theme, rebuildDust])

  /** 绘制循环 */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let frame = 0
    const render = (time: number) => {
      const { width, height } = sizeRef.current
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.max(1, Math.floor(width * dpr))
        canvas.height = Math.max(1, Math.floor(height * dpr))
      }
      const background = themeRef.current === 'dark' ? '#050506' : '#ffffff'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = background
      ctx.fillRect(0, 0, width, height)

      const view = viewRef.current
      // 尘埃层：世界坐标 → 屏幕
      if (dustCanvasRef.current) {
        ctx.save()
        ctx.translate(width / 2 + view.x, height / 2 + view.y)
        ctx.scale(view.zoom, view.zoom)
        ctx.globalCompositeOperation = 'lighter'
        ctx.drawImage(dustCanvasRef.current, -width / 2, -height / 2, width, height)
        ctx.globalCompositeOperation = 'source-over'
        ctx.restore()
      }

      ctx.save()
      ctx.translate(width / 2 + view.x, height / 2 + view.y)
      ctx.scale(view.zoom, view.zoom)

      const stars = layoutRef.current

      // 星际丝状连线：只在相邻星之间，用带随机控制点的曲线
      ctx.lineWidth = 0.6 / view.zoom
      for (let i = 0; i < stars.length; i += 1) {
        for (let j = i + 1; j < stars.length; j += 1) {
          const a = stars[i]
          const b = stars[j]
          const distance = Math.hypot(a.x - b.x, a.y - b.y)
          if (distance > 150) continue
          const active = selectedRef.current === a.id || selectedRef.current === b.id
          ctx.beginPath()
          ctx.strokeStyle = a.color
          ctx.globalAlpha = active ? 0.35 : 0.07
          const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.18
          const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.18
          ctx.moveTo(a.x, a.y)
          ctx.quadraticCurveTo(mx, my, b.x, b.y)
          ctx.stroke()
        }
      }

      // 恒星本体：核心 + 外发光（呼吸）
      for (const star of stars) {
        const pulse = 1 + Math.sin(time / 1400 + star.phase) * 0.12
        const radius = star.radius * pulse
        const selected = selectedRef.current === star.id
        const hover = hoveredRef.current === star.id

        const glow = ctx.createRadialGradient(star.x, star.y, 0, star.x, star.y, radius * 7)
        glow.addColorStop(0, `${star.color}${selected ? 'cc' : '88'}`)
        glow.addColorStop(0.35, `${star.color}30`)
        glow.addColorStop(1, `${star.color}00`)
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(star.x, star.y, radius * 7, 0, Math.PI * 2)
        ctx.fill()

        ctx.globalCompositeOperation = 'source-over'
        ctx.beginPath()
        ctx.fillStyle = star.color
        ctx.arc(star.x, star.y, radius * (hover ? 1.35 : 1), 0, Math.PI * 2)
        ctx.fill()

        // 白热核心
        ctx.beginPath()
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.arc(star.x, star.y, radius * 0.42, 0, Math.PI * 2)
        ctx.fill()

        // 十字星芒：参考图里的亮星都带一点衍射感
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = star.color
        ctx.globalAlpha = selected ? 0.75 : 0.45
        ctx.lineWidth = 0.7 / view.zoom
        ctx.beginPath()
        ctx.moveTo(star.x - radius * 3.4, star.y)
        ctx.lineTo(star.x + radius * 3.4, star.y)
        ctx.moveTo(star.x, star.y - radius * 3.4)
        ctx.lineTo(star.x, star.y + radius * 3.4)
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'

        if (selected) {
          ctx.beginPath()
          ctx.strokeStyle = '#ffffff'
          ctx.globalAlpha = 0.7
          ctx.lineWidth = 1.2 / view.zoom
          ctx.arc(star.x, star.y, radius * 2.6, 0, Math.PI * 2)
          ctx.stroke()
          ctx.globalAlpha = 1
        }
      }

      // 核心（角色）：一个亮核，不做大圆
      const nucleusPulse = 1 + Math.sin(time / 2000) * 0.08
      const nucleus = 14 * nucleusPulse
      const coreGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, nucleus * 9)
      coreGlow.addColorStop(0, 'rgba(134,239,172,0.85)')
      coreGlow.addColorStop(0.25, 'rgba(74,222,128,0.25)')
      coreGlow.addColorStop(1, 'rgba(74,222,128,0)')
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = coreGlow
      ctx.beginPath()
      ctx.arc(0, 0, nucleus * 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      if (coreAvatar) {
        ctx.globalAlpha = 0.9
        ctx.beginPath()
        ctx.arc(0, 0, nucleus, 0, Math.PI * 2)
        ctx.clip()
        const image = new Image()
        image.src = coreAvatar
        try {
          ctx.drawImage(image, -nucleus, -nucleus, nucleus * 2, nucleus * 2)
        } catch {
          /* 头像加载失败就只留光核 */
        }
        ctx.globalAlpha = 1
      } else {
        ctx.beginPath()
        ctx.fillStyle = 'rgba(255,255,255,0.95)'
        ctx.arc(0, 0, nucleus * 0.5, 0, Math.PI * 2)
        ctx.fill()
      }

      ctx.restore()
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [coreAvatar])

  /** 屏幕坐标 → 世界坐标 */
  const toWorld = (clientX: number, clientY: number) => {
    const host = hostRef.current
    if (!host) return { x: 0, y: 0 }
    const rect = host.getBoundingClientRect()
    const view = viewRef.current
    return {
      x: (clientX - rect.left - rect.width / 2 - view.x) / view.zoom,
      y: (clientY - rect.top - rect.height / 2 - view.y) / view.zoom,
    }
  }

  const hitTest = (clientX: number, clientY: number) => {
    const point = toWorld(clientX, clientY)
    let best: { id: string; distance: number } | null = null
    for (const star of layoutRef.current) {
      const distance = Math.hypot(star.x - point.x, star.y - point.y)
      if (distance < star.radius * 3 + 8 && (!best || distance < best.distance)) {
        best = { id: star.id, distance }
      }
    }
    return best?.id ?? null
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const view = viewRef.current
      const rect = host.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top
      const factor = Math.exp(-event.deltaY * 0.0015)
      const zoom = Math.min(6, Math.max(0.35, view.zoom * factor))
      const worldX = (px - rect.width / 2 - view.x) / view.zoom
      const worldY = (py - rect.height / 2 - view.y) / view.zoom
      viewRef.current = {
        zoom,
        x: px - rect.width / 2 - worldX * zoom,
        y: py - rect.height / 2 - worldY * zoom,
      }
      setZoomPercent(Math.round(zoom * 100))
    }

    host.addEventListener('wheel', onWheel, { passive: false })
    return () => host.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
      onPointerDown={(event) => {
        dragRef.current = {
          active: true,
          sx: event.clientX,
          sy: event.clientY,
          ox: viewRef.current.x,
          oy: viewRef.current.y,
          moved: false,
        }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current
        if (drag.active) {
          const dx = event.clientX - drag.sx
          const dy = event.clientY - drag.sy
          if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
          viewRef.current = { ...viewRef.current, x: drag.ox + dx, y: drag.oy + dy }
        } else {
          setHovered(hitTest(event.clientX, event.clientY))
        }
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current
        drag.active = false
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        if (!drag.moved) {
          const id = hitTest(event.clientX, event.clientY)
          onSelect(id && id !== selectedId ? id : null)
        }
      }}
      onPointerLeave={() => setHovered(null)}
      onDoubleClick={() => {
        viewRef.current = { zoom: 1, x: 0, y: 0 }
        setZoomPercent(100)
      }}
      aria-label={`${coreLabel} 的记忆星图`}
      role="img"
    >
      <canvas ref={canvasRef} className="size-full" />

      <div
        className="absolute bottom-5 right-5 flex items-center gap-1.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/90 p-1.5 backdrop-blur-md"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          title="缩小"
          onClick={() => {
            viewRef.current = { ...viewRef.current, zoom: Math.max(0.35, viewRef.current.zoom / 1.25) }
            setZoomPercent(Math.round(viewRef.current.zoom * 100))
          }}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <Minus className="size-3.5" />
        </button>
        <span className="min-w-10 text-center text-[11px] tabular-nums text-(--color-text-secondary)">
          {zoomPercent}%
        </span>
        <button
          type="button"
          title="放大"
          onClick={() => {
            viewRef.current = { ...viewRef.current, zoom: Math.min(6, viewRef.current.zoom * 1.25) }
            setZoomPercent(Math.round(viewRef.current.zoom * 100))
          }}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <Plus className="size-3.5" />
        </button>
        <button
          type="button"
          title="复位"
          onClick={() => {
            viewRef.current = { zoom: 1, x: 0, y: 0 }
            setZoomPercent(100)
          }}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <RotateCcw className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
