import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Move, Plus, RotateCcw, RotateCw } from 'lucide-react'

/** 星图里的一颗「记忆星」 */
export interface NebulaStar {
  id: string
  importance: number
  /** 放大近景后显示在星点旁边的短文本 */
  label?: string
  /** Basic Memory 中这条笔记包含的 observation 数量 */
  observationCount?: number
  /** 由 Markdown `[[...]]` 解析出的目标记忆 id */
  connections?: string[]
}

export type NebulaViewMode = 'single' | 'multi'

export interface NebulaConnection {
  fromId: string
  toId: string
}

interface MemoryNebulaProps {
  stars: NebulaStar[]
  mode: NebulaViewMode
  selectedId: string | null
  selectedConnection: NebulaConnection | null
  chainIds?: string[]
  onSelect: (id: string | null) => void
  onSelectConnection: (connection: NebulaConnection | null) => void
  theme: 'dark' | 'light'
  /** 核心（角色）的文字兜底，用于无障碍读屏 */
  coreLabel: string
  coreAvatar?: string
}

interface StarLayout {
  id: string
  importance: number
  label: string
  x: number
  y: number
  /** 波动前的基准深度：让记忆像海水里的光点一样垂直起伏 */
  baseY: number
  z: number
  radius: number
  color: string
  phase: number
  layer: number
  layerIndex: number
  revealAt: number
  observationCount: number
  connections: string[]
}

interface StarEdge {
  a: number
  b: number
  kind: 'relation' | 'peer' | 'hierarchy'
}

interface MistParticle {
  x: number
  y: number
  z: number
  color: string
  alpha: number
  size: number
}

interface ProjectedStar {
  star: StarLayout
  x: number
  y: number
  scale: number
  depth: number
}

interface OrbLayout {
  layer: number
  label: string
  color: string
  count: number
  center: { x: number; y: number; z: number }
  radius: number
}

const STAR_COLORS: Record<number, string> = {
  1: '#38bdf8',
  2: '#38bdf8',
  3: '#a78bfa',
  4: '#f59e0b',
  5: '#fb7185',
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const CAMERA_DISTANCE = 3.55
const MIN_ZOOM = 0.62
const MAX_ZOOM = 4.6
/** 记忆海的横向半径（世界坐标，投影时会再按画布缩放） */
const SEA_RADIUS = 1.28
/** 记忆海的纵深：给「海」留出上下的厚度，又不至于变成一团球 */
const SEA_DEPTH = 0.55

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function starColor(importance: number): string {
  return STAR_COLORS[Math.min(5, Math.max(1, Math.round(importance)))] ?? '#a78bfa'
}

function orbLayer(importance: number): number {
  const layer = Math.min(5, Math.max(1, Math.round(importance)))
  return layer <= 2 ? 1 : layer
}

/** 稳定伪随机：同一份数据每次生成相同的星云。 */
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

function shortLabel(value: string | undefined): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return '记忆'
  return text.length > 22 ? `${text.slice(0, 22)}…` : text
}

/**
 * 记忆不是铺在一个平面上，而是按重要度分布在不同的球壳里。
 * 越重要的记忆越靠近角色核心；普通记忆形成最外层。
 */
function layoutStars(stars: NebulaStar[], mode: NebulaViewMode): StarLayout[] {
  const random = mulberry32(20261029)

  if (mode === 'single') {
    const ordered = stars
      .map((star) => ({ star, sort: random() }))
      .sort((left, right) => left.sort - right.sort)
      .map(({ star }) => star)
    return ordered.map((star, index) => {
      const importance = Math.min(5, Math.max(1, Math.round(star.importance)))
      const vertical = 1 - (2 * (index + 0.5)) / Math.max(1, stars.length)
      const ringRadius = Math.sqrt(Math.max(0, 1 - vertical * vertical))
      const theta = index * GOLDEN_ANGLE + 0.37
      const radius = Math.cbrt(random()) * 0.94
      return {
        id: star.id,
        importance,
        label: shortLabel(star.label),
        x: Math.cos(theta) * ringRadius * radius,
        y: vertical * radius,
        baseY: vertical * radius,
        z: Math.sin(theta) * ringRadius * radius,
        radius: 1.2,
        color: starColor(importance),
        phase: random() * Math.PI * 2,
        layer: orbLayer(importance),
        layerIndex: index,
        revealAt:
          (index / Math.max(1, stars.length)) * 1400 + random() * 120,
        observationCount: star.observationCount ?? 1,
        connections: star.connections ?? [],
      }
    })
  }

  // 记忆海：在一个扁球体积里随机分布（中间密、边缘疏）。
  // 重要度只决定颜色与大小，整片海看起来是有深度的水体，而不是一颗球。
  const ordered = stars
    .map((star) => ({ star, sort: random() }))
    .sort((left, right) => left.sort - right.sort)
    .map(({ star }) => star)

  return ordered.map((star, index) => {
    const importance = Math.min(5, Math.max(1, Math.round(star.importance)))
    const vertical = random() * 2 - 1
    const theta = random() * Math.PI * 2
    const ringRadius = Math.sqrt(Math.max(0, 1 - vertical * vertical))
    const radial = Math.cbrt(random()) * SEA_RADIUS
    const y = vertical * SEA_DEPTH
    return {
      id: star.id,
      importance,
      label: shortLabel(star.label),
      x: Math.cos(theta) * ringRadius * radial,
      y,
      baseY: y,
      z: Math.sin(theta) * ringRadius * radial,
      radius: 1.2,
      color: starColor(importance),
      phase: random() * Math.PI * 2,
      layer: orbLayer(importance),
      layerIndex: index,
      revealAt:
        (index / Math.max(1, ordered.length)) * 1400 + random() * 120,
      observationCount: star.observationCount ?? 1,
      connections: star.connections ?? [],
    }
  })
}

function buildOrbs(stars: StarLayout[], mode: NebulaViewMode): OrbLayout[] {
  if (mode === 'single') {
    return stars.length
      ? [
          {
            layer: 0,
            label: '记忆星云',
            color: '#38bdf8',
            count: stars.length,
            center: { x: 0, y: 0, z: 0 },
            radius: Math.max(...stars.map((star) => Math.hypot(star.x, star.y, star.z))),
          },
        ]
      : []
  }

  return stars.length
    ? [
        {
          layer: 0,
          label: '记忆海',
          color: '#38bdf8',
          count: stars.length,
          center: { x: 0, y: 0, z: 0 },
          radius: Math.max(
            ...stars.map((star) => Math.hypot(star.x, star.y, star.z)),
          ),
        },
      ]
    : []
}

/** 关系边只连接真实关联、球内少量星链和相邻重要度球体之间的桥。 */
function buildEdges(stars: StarLayout[]): StarEdge[] {
  const edges: StarEdge[] = []
  const seen = new Set<string>()
  const indexById = new Map(stars.map((star, index) => [star.id, index]))
  const groups = new Map<number, number[]>()

  const addEdge = (a: number, b: number, kind: StarEdge['kind']) => {
    const left = Math.min(a, b)
    const right = Math.max(a, b)
    const key = `${left}:${right}`
    if (left === right || seen.has(key)) return
    seen.add(key)
    edges.push({ a: left, b: right, kind })
  }

  stars.forEach((star, index) => {
    const group = groups.get(star.layer)
    if (group) group.push(index)
    else groups.set(star.layer, [index])

    for (const target of star.connections ?? []) {
      const targetIndex = indexById.get(target)
      if (targetIndex !== undefined) addEdge(index, targetIndex, 'relation')
    }
  })

  // 每个球内部只保留少量星链，避免几百个尘点形成毛球。
  for (const group of groups.values()) {
    const visible = group.slice(0, 12)
    for (let index = 1; index < visible.length; index += 1) {
      addEdge(visible[index - 1], visible[index], 'hierarchy')
    }
  }

  // 相邻分类球之间保留一座短桥，表达“重要记忆触发一般记忆、再触发普通记忆”。
  for (const [outerLayer, innerLayer] of [
    [5, 4],
    [4, 3],
    [3, 1],
  ] as const) {
    const outer = groups.get(outerLayer) ?? []
    const inner = groups.get(innerLayer) ?? []
    if (!outer.length || !inner.length) continue
    const source = outer[0]
    let target = inner[0]
    let nearest = Number.POSITIVE_INFINITY
    for (const candidate of inner) {
      const distance = Math.hypot(
        stars[source].x - stars[candidate].x,
        stars[source].y - stars[candidate].y,
        stars[source].z - stars[candidate].z,
      )
      if (distance < nearest) {
        nearest = distance
        target = candidate
      }
    }
    addEdge(source, target, 'hierarchy')
  }

  // 稀疏数据时给每颗星补一条「最近邻」连线：整张图读起来是一张星座网，
  // 而不是一撮互不相干的亮点。数量多时只处理孤立点，避免边数爆炸。
  const degree = new Map<number, number>()
  for (const edge of edges) {
    degree.set(edge.a, (degree.get(edge.a) ?? 0) + 1)
    degree.set(edge.b, (degree.get(edge.b) ?? 0) + 1)
  }
  const connectNearest = (index: number) => {
    const star = stars[index]
    let nearest = -1
    let nearestDistance = Number.POSITIVE_INFINITY
    for (let other = 0; other < stars.length; other += 1) {
      if (other === index) continue
      const candidate = stars[other]
      const distance = Math.hypot(
        star.x - candidate.x,
        star.y - candidate.y,
        star.z - candidate.z,
      )
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearest = other
      }
    }
    if (nearest < 0) return
    addEdge(index, nearest, 'peer')
    degree.set(index, (degree.get(index) ?? 0) + 1)
    degree.set(nearest, (degree.get(nearest) ?? 0) + 1)
  }

  if (stars.length <= 160) {
    stars.forEach((_star, index) => connectNearest(index))
  } else {
    stars.forEach((_star, index) => {
      if ((degree.get(index) ?? 0) === 0) connectNearest(index)
    })
  }

  return edges
}

/** 角色核连接核心球中的记忆，并且分别连到另外三个分类球的入口。 */
function buildCoreEdges(stars: StarLayout[]): number[] {
  if (stars.length === 0) return []
  const groups = new Map<number, number[]>()
  stars.forEach((star, index) => {
    const group = groups.get(star.layer)
    if (group) group.push(index)
    else groups.set(star.layer, [index])
  })

  const targets: number[] = []
  for (const [layer, group] of groups) {
    if (layer === 5) {
      targets.push(...group.slice(0, 6))
      continue
    }
    const nearest = [...group].sort((left, right) => {
      const leftDistance = Math.hypot(
        stars[left].x,
        stars[left].y,
        stars[left].z,
      )
      const rightDistance = Math.hypot(
        stars[right].x,
        stars[right].y,
        stars[right].z,
      )
      return leftDistance - rightDistance
    })[0]
    if (nearest !== undefined) targets.push(nearest)
  }
  return [...new Set(targets)]
}

/** 把记忆色向尘埃色混一点，避免整个球变成彩色噪点 */
function mixHex(from: string, to: string, ratio: number): string {
  const parse = (hex: string) => {
    const value = hex.replace('#', '')
    return [
      Number.parseInt(value.slice(0, 2), 16),
      Number.parseInt(value.slice(2, 4), 16),
      Number.parseInt(value.slice(4, 6), 16),
    ]
  }
  try {
    const [r1, g1, b1] = parse(from)
    const [r2, g2, b2] = parse(to)
    const mix = (a: number, b: number) => Math.round(a + (b - a) * ratio)
    return `rgb(${mix(r1, r2)}, ${mix(g1, g2)}, ${mix(b1, b2)})`
  } catch {
    return from
  }
}

/** 记忆周围的体积星尘。数量随记忆数量增长，所以页面会从一粒光长成完整星云球。 */
function buildMist(stars: StarLayout[]): MistParticle[] {
  if (stars.length === 0) return []
  const random = mulberry32(88117)
  const particles: MistParticle[] = []
  const particlesPerStar = Math.max(
    1,
    Math.floor(Math.min(6500, Math.max(800, stars.length * 6)) / stars.length),
  )

  for (const star of stars) {
    const count = particlesPerStar + (star.importance >= 4 ? 2 : 0)
    const sigma = 0.012 + star.importance * 0.004
    for (let i = 0; i < count; i += 1) {
      particles.push({
        x: star.x + gaussian(random) * sigma,
        y: star.y + gaussian(random) * sigma,
        z: star.z + gaussian(random) * sigma,
        color: mixHex(star.color, '#dbeafe', 0.74),
        alpha: 0.01 + random() * 0.032,
        size: 0.28 + random() * 0.7,
      })
    }
  }

  return particles
}

/** 把 CSS 颜色（#rgb / #rrggbb / rgb() / rgba()）转成 RGB 三元组 */
function parseColorToRgb(value: string): [number, number, number] | null {
  const raw = String(value ?? '').trim()
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((char) => char + char)
            .join('')
        : hex[1]
    const numeric = Number.parseInt(digits, 16)
    return [(numeric >> 16) & 255, (numeric >> 8) & 255, numeric & 255]
  }
  const rgb = raw.match(/^rgba?\(([^)]+)\)$/i)
  if (rgb) {
    const parts = rgb[1]
      .split(/[,/\s]+/)
      .map((part) => Number.parseFloat(part))
      .filter((part) => Number.isFinite(part))
    if (parts.length >= 3) {
      return [parts[0], parts[1], parts[2]]
    }
  }
  return null
}

/** 当前主题的品牌强调色（跟随 --color-accent），用于星云辉光与连线 */
function themeAccentRgb(theme: 'dark' | 'light'): [number, number, number] {
  const fallback: [number, number, number] =
    theme === 'dark' ? [34, 197, 94] : [22, 163, 74]
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-accent')
    .trim()
  return parseColorToRgb(raw) ?? fallback
}

function buildBackground(
  width: number,
  height: number,
  theme: 'dark' | 'light',
): HTMLCanvasElement {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(width * dpr))
  canvas.height = Math.max(1, Math.floor(height * dpr))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(dpr, dpr)

  // 画布底色跟随应用主题 token，而不是写死黑白：浅色皮肤下不再是一块突兀的黑。
  const tokenBackground =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement)
          .getPropertyValue('--color-bg-primary')
          .trim()
      : ''
  ctx.fillStyle =
    tokenBackground || (theme === 'dark' ? '#07080c' : '#f7f9fc')
  ctx.fillRect(0, 0, width, height)

  const random = mulberry32(theme === 'dark' ? 21073 : 31073)
  const centerX = width * 0.53
  const centerY = height * 0.51
  const maxRadius = Math.hypot(width, height) * 0.58
  const count = theme === 'dark' ? 2600 : 1800

  for (let i = 0; i < count; i += 1) {
    const angle = random() * Math.PI * 2
    const distance = maxRadius * Math.pow(random(), 0.78)
    const x = centerX + Math.cos(angle) * distance
    const y = centerY + Math.sin(angle) * distance * 0.88
    const roll = random()
    ctx.fillStyle =
      theme === 'dark'
        ? roll > 0.975
          ? '#f59e0b'
          : roll > 0.94
            ? '#38bdf8'
            : '#e2e8f0'
        : '#64748b'
    ctx.globalAlpha =
      theme === 'dark'
        ? (0.012 + random() * 0.055) * (1 - (distance / maxRadius) * 0.5)
        : 0.018 + random() * 0.032
    const size = 0.3 + random() * (theme === 'dark' ? 0.6 : 0.45)
    ctx.fillRect(x, y, size, size)
  }

  ctx.globalAlpha = 1

  // 记忆星云：颜色取自当前主题的 --color-accent，
  // 换主题 / 换强调色时画布会一起变，而不是写死一组绿色。
  const accent = themeAccentRgb(theme)
  const accentRgb = `${accent[0]},${accent[1]},${accent[2]}`
  const coreGlow = ctx.createRadialGradient(
    centerX,
    centerY,
    0,
    centerX,
    centerY,
    maxRadius * 0.85,
  )
  coreGlow.addColorStop(
    0,
    `rgba(${accentRgb},${theme === 'dark' ? 0.16 : 0.1})`,
  )
  coreGlow.addColorStop(
    0.42,
    `rgba(${accentRgb},${theme === 'dark' ? 0.07 : 0.045})`,
  )
  coreGlow.addColorStop(1, `rgba(${accentRgb},0)`)
  ctx.fillStyle = coreGlow
  ctx.fillRect(0, 0, width, height)

  // 边缘压暗，让中心星群浮起来；浅色只做极轻的收边。
  const vignette = ctx.createRadialGradient(
    centerX,
    centerY,
    maxRadius * 0.3,
    centerX,
    centerY,
    maxRadius * 1.05,
  )
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(
    1,
    theme === 'dark' ? 'rgba(3,7,6,0.62)' : 'rgba(15,23,42,0.06)',
  )
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)

  return canvas
}

function makeGlowSprite(color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, `${color}ee`)
  gradient.addColorStop(0.12, `${color}aa`)
  gradient.addColorStop(0.38, `${color}34`)
  gradient.addColorStop(1, `${color}00`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return canvas
}

export default function MemoryNebula3D({
  stars,
  mode,
  selectedId,
  selectedConnection,
  chainIds = [],
  onSelect,
  onSelectConnection,
  theme,
  coreLabel,
  coreAvatar,
}: MemoryNebulaProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const backgroundRef = useRef<HTMLCanvasElement | null>(null)
  const avatarRef = useRef<HTMLImageElement | null>(null)
  const sizeRef = useRef({ width: 900, height: 700 })
  const viewRef = useRef({ yaw: -0.42, pitch: 0.26, zoom: 1, x: 0, y: 0 })
  const growthRef = useRef(0)
  const revealStartRef = useRef(0)
  const lastInteractionRef = useRef(0)
  const dragRef = useRef({
    active: false,
    sx: 0,
    sy: 0,
    yaw: 0,
    pitch: 0,
    x: 0,
    y: 0,
    mode: 'rotate' as 'rotate' | 'move',
    button: 0,
    moved: false,
  })

  const [zoomPercent, setZoomPercent] = useState(100)
  const [hovered, setHovered] = useState<string | null>(null)
  const [hoveredConnection, setHoveredConnection] =
    useState<NebulaConnection | null>(null)
  const [interactionMode, setInteractionMode] = useState<'rotate' | 'move'>(
    'rotate',
  )

  const layout = useMemo(() => layoutStars(stars, mode), [stars, mode])
  const orbs = useMemo(() => buildOrbs(layout, mode), [layout, mode])
  const edges = useMemo(() => buildEdges(layout), [layout])
  const coreEdges = useMemo(() => buildCoreEdges(layout), [layout])
  const mist = useMemo(() => buildMist(layout), [layout])
  const glowSprites = useMemo(
    () => ({
      normal: makeGlowSprite(STAR_COLORS[1]),
      general: makeGlowSprite(STAR_COLORS[3]),
      important: makeGlowSprite(STAR_COLORS[4]),
      core: makeGlowSprite(STAR_COLORS[5]),
    }),
    [],
  )
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const orbsRef = useRef(orbs)
  orbsRef.current = orbs
  const edgesRef = useRef(edges)
  edgesRef.current = edges
  const coreEdgesRef = useRef(coreEdges)
  coreEdgesRef.current = coreEdges
  const mistRef = useRef(mist)
  mistRef.current = mist
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const selectedConnectionRef = useRef(selectedConnection)
  selectedConnectionRef.current = selectedConnection
  const chainIdsRef = useRef(new Set(chainIds))
  chainIdsRef.current = new Set(chainIds)
  const hoveredRef = useRef(hovered)
  hoveredRef.current = hovered
  const hoveredConnectionRef = useRef(hoveredConnection)
  hoveredConnectionRef.current = hoveredConnection
  const themeRef = useRef(theme)
  // 以 DOM 上的 .dark 为准：主题切换时 CSS token 会先变，React 的 theme prop
  // 可能晚一帧甚至不重渲染，星图画布必须跟着实际皮肤走。
  themeRef.current =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light'
  const accentRef = useRef('#22c55e')

  const maturityTarget = Math.min(1, Math.pow(stars.length / 28, 0.55))

  const rebuildBackground = useCallback(() => {
    const { width, height } = sizeRef.current
    backgroundRef.current = buildBackground(width, height, themeRef.current)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new ResizeObserver(() => {
      sizeRef.current = { width: host.clientWidth, height: host.clientHeight }
      rebuildBackground()
    })
    observer.observe(host)
    sizeRef.current = { width: host.clientWidth, height: host.clientHeight }
    rebuildBackground()
    return () => observer.disconnect()
  }, [rebuildBackground])

  useEffect(() => {
    // React 的子组件 effect 会先于父级 ThemeProvider 执行；主题切换时立刻重建
    // 会读到切换前的 CSS token（深色界面里出现浅色星图）。放到下一帧，
    // 等 .dark 类名和 token 生效后再取色重建。
    const frame = requestAnimationFrame(() => {
      const [red, green, blue] = themeAccentRgb(theme)
      accentRef.current = `#${[red, green, blue]
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('')}`
      rebuildBackground()
    })
    return () => cancelAnimationFrame(frame)
  }, [theme, rebuildBackground])

  // 兜底：直接监听 <html> 的 class 变化，任何途径切换主题都能重绘画布。
  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const sync = () => {
      const next = root.classList.contains('dark') ? 'dark' : 'light'
      if (themeRef.current === next) return
      themeRef.current = next
      const [red, green, blue] = themeAccentRgb(next)
      accentRef.current = `#${[red, green, blue]
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('')}`
      rebuildBackground()
    }
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [rebuildBackground])

  useEffect(() => {
    revealStartRef.current = performance.now()
    growthRef.current = Math.min(growthRef.current, 0.05)
  }, [layout])

  useEffect(() => {
    if (!coreAvatar) {
      avatarRef.current = null
      return
    }
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      avatarRef.current = image
    }
    image.src = coreAvatar
    return () => {
      image.onload = null
      if (avatarRef.current === image) avatarRef.current = null
    }
  }, [coreAvatar])

  const project = useCallback(
    (
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      view: { yaw: number; pitch: number; zoom: number; x: number; y: number },
      growth: number,
    ) => {
      const cosYaw = Math.cos(view.yaw)
      const sinYaw = Math.sin(view.yaw)
      const cosPitch = Math.cos(view.pitch)
      const sinPitch = Math.sin(view.pitch)

      const rotatedX = x * cosYaw + z * sinYaw
      const yawZ = -x * sinYaw + z * cosYaw
      const rotatedY = y * cosPitch - yawZ * sinPitch
      const rotatedZ = y * sinPitch + yawZ * cosPitch

      const radius = Math.min(width, height) * 0.31 * view.zoom * growth
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE - rotatedZ * 0.92)
      return {
        x: width / 2 + view.x + rotatedX * radius * perspective,
        y: height / 2 + view.y + rotatedY * radius * perspective,
        scale: perspective,
        depth: rotatedZ,
      }
    },
    [],
  )

  const projectLayout = useCallback(
    (width: number, height: number, growth: number): ProjectedStar[] => {
      const view = viewRef.current
      return layoutRef.current.map((star) => {
        const point = project(star.x, star.y, star.z, width, height, view, growth)
        return { star, ...point }
      })
    },
    [project],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let frame = 0
    let previous = performance.now()

    const render = (time: number) => {
      const delta = Math.min(50, time - previous)
      previous = time
      const { width, height } = sizeRef.current
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (
        canvas.width !== Math.floor(width * dpr) ||
        canvas.height !== Math.floor(height * dpr)
      ) {
        canvas.width = Math.max(1, Math.floor(width * dpr))
        canvas.height = Math.max(1, Math.floor(height * dpr))
      }

      if (
        !dragRef.current.active &&
        time - lastInteractionRef.current > 2200 &&
        selectedRef.current === null
      ) {
        viewRef.current.yaw += delta * 0.000025
      }

      growthRef.current +=
        (maturityTarget - growthRef.current) * (1 - Math.exp(-delta / 260))
      const growth = growthRef.current
      const view = viewRef.current
      const dark = themeRef.current === 'dark'
      const brightnessFactor = 0.42

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      if (backgroundRef.current) {
        ctx.drawImage(backgroundRef.current, 0, 0, width, height)
      } else {
        ctx.fillStyle = dark ? '#050506' : '#ffffff'
        ctx.fillRect(0, 0, width, height)
      }

      const worldScale = Math.min(width, height) * 0.31 * view.zoom * growth

      for (const orb of orbsRef.current) {
        const center = project(
          orb.center.x,
          orb.center.y,
          orb.center.z,
          width,
          height,
          view,
          growth,
        )
        const orbRadius = Math.max(22, orb.radius * worldScale * 1.24)
        const sphereHaze = ctx.createRadialGradient(
          center.x,
          center.y,
          orbRadius * 0.05,
          center.x,
          center.y,
          orbRadius,
        )
        sphereHaze.addColorStop(0, `${orb.color}${dark ? '22' : '12'}`)
        sphereHaze.addColorStop(0.6, `${orb.color}${dark ? '0d' : '08'}`)
        sphereHaze.addColorStop(1, `${orb.color}00`)
        ctx.fillStyle = sphereHaze
        ctx.globalAlpha = 0.42
        ctx.beginPath()
        ctx.arc(center.x, center.y, orbRadius, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // 先画体积星尘，让球具有雾气和厚度。
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over'
      const particles = mistRef.current
      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i]
        const point = project(
          particle.x,
          particle.y,
          particle.z,
          width,
          height,
          view,
          growth,
        )
        const frontBoost = 0.6 + ((point.depth + 1) / 2) * 0.65
        ctx.globalAlpha =
          particle.alpha *
          frontBoost *
          Math.min(1, growth * 2.2) *
          brightnessFactor
        ctx.fillStyle = dark ? particle.color : '#64748b'
        const size = Math.max(0.35, particle.size * point.scale)
        ctx.fillRect(point.x, point.y, size, size)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'

      // 整片海在缓慢呼吸：每个记忆点围绕自己的基准深度上下浮动。
      for (const star of layoutRef.current) {
        star.y = star.baseY + Math.sin(time * 0.00055 + star.phase) * 0.045
      }
      const projected = projectLayout(width, height, growth)
      const selected = selectedRef.current
      const hover = hoveredRef.current
      const revealElapsed = time - revealStartRef.current

      // 角色核先点亮入口记忆，再由 Basic Memory 关系向相关记忆传播。
      const coreX = width / 2 + view.x
      const coreY = height / 2 + view.y
      coreEdgesRef.current.forEach((targetIndex, coreIndex) => {
        const target = projected[targetIndex]
        if (!target) return
        const reveal = clamp((revealElapsed - target.star.revealAt) / 850, 0, 1)
        if (reveal <= 0) return
        const controlX = (coreX + target.x) / 2 + (target.y - coreY) * 0.08
        const controlY = (coreY + target.y) / 2 - (target.x - coreX) * 0.08
        ctx.strokeStyle = '#5eead4'
        ctx.globalAlpha = 0.18 * reveal * brightnessFactor
        ctx.lineWidth = 0.8
        ctx.beginPath()
        ctx.moveTo(coreX, coreY)
        ctx.quadraticCurveTo(controlX, controlY, target.x, target.y)
        ctx.stroke()

        const t = ((time / 3200 + coreIndex * 0.17) % 1 + 1) % 1
        const inverse = 1 - t
        const pulseX =
          inverse * inverse * coreX +
          2 * inverse * t * controlX +
          t * t * target.x
        const pulseY =
          inverse * inverse * coreY +
          2 * inverse * t * controlY +
          t * t * target.y
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.65 * reveal * brightnessFactor
        ctx.fillStyle = '#ccfbf1'
        ctx.beginPath()
        ctx.arc(pulseX, pulseY, 1.15, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
      })
      ctx.globalAlpha = 1

      // 连线在星点之前绘制，形成若隐若现的星链。
      for (let edgeIndex = 0; edgeIndex < edgesRef.current.length; edgeIndex += 1) {
        const edge = edgesRef.current[edgeIndex]
        const left = projected[edge.a]
        const right = projected[edge.b]
        if (!left || !right) continue
        const revealA = clamp((revealElapsed - left.star.revealAt) / 700, 0, 1)
        const revealB = clamp((revealElapsed - right.star.revealAt) / 700, 0, 1)
        const reveal = Math.min(revealA, revealB)
        if (reveal <= 0) continue

        const selectedEdge = selectedConnectionRef.current
        const hoveredEdge = hoveredConnectionRef.current
        const sameSelectedEdge =
          selectedEdge &&
          ((selectedEdge.fromId === left.star.id &&
            selectedEdge.toId === right.star.id) ||
            (selectedEdge.fromId === right.star.id &&
              selectedEdge.toId === left.star.id))
        const sameHoveredEdge =
          hoveredEdge &&
          ((hoveredEdge.fromId === left.star.id &&
            hoveredEdge.toId === right.star.id) ||
            (hoveredEdge.fromId === right.star.id &&
              hoveredEdge.toId === left.star.id))
        const chainEdge =
          chainIdsRef.current.has(left.star.id) &&
          chainIdsRef.current.has(right.star.id)
        const active =
          selected === left.star.id ||
          selected === right.star.id ||
          Boolean(sameSelectedEdge || sameHoveredEdge) ||
          chainEdge
        const depth = (left.depth + right.depth) / 2
        const depthFade = 0.38 + ((depth + 1) / 2) * 0.62
        const zoomBoost = clamp(0.62 + (view.zoom - 1) * 0.3, 0.62, 1)
        ctx.beginPath()
        ctx.strokeStyle =
          edge.kind === 'peer' ? left.star.color : accentRef.current
        ctx.globalAlpha =
          (active
            ? sameSelectedEdge
              ? 0.78
              : 0.55
            : edge.kind === 'relation'
              ? 0.5
              : edge.kind === 'hierarchy'
                ? 0.26
                : 0.3) *
          reveal *
          depthFade *
          zoomBoost *
          brightnessFactor *
          (dark ? 1 : 1.7)
        ctx.lineWidth =
          (active
            ? sameSelectedEdge
              ? 1.6
              : 1.35
            : edge.kind === 'relation'
              ? 1.15
              : edge.kind === 'hierarchy'
                ? 0.85
                : 0.7) / Math.max(1, view.zoom * 0.78)

        const midX = (left.x + right.x) / 2
        const midY = (left.y + right.y) / 2
        const bend =
          edge.kind === 'relation' ? 0.13 : edge.kind === 'hierarchy' ? 0.08 : 0.035
        const controlX = midX + (right.y - left.y) * bend
        const controlY = midY + (left.x - right.x) * bend
        ctx.moveTo(left.x, left.y)
        ctx.quadraticCurveTo(controlX, controlY, right.x, right.y)
        ctx.stroke()

        if (edge.kind !== 'peer') {
          const t = ((time / 2600 + edgeIndex * 0.113) % 1 + 1) % 1
          const inverse = 1 - t
          const pulseX =
            inverse * inverse * left.x +
            2 * inverse * t * controlX +
            t * t * right.x
          const pulseY =
            inverse * inverse * left.y +
            2 * inverse * t * controlY +
            t * t * right.y
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha =
            (active ? 0.72 : 0.34) *
            reveal *
            depthFade *
            brightnessFactor
          ctx.fillStyle = accentRef.current
          ctx.beginPath()
          ctx.arc(pulseX, pulseY, 1, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalCompositeOperation = 'source-over'
        }
      }
      ctx.globalAlpha = 1

      projected.sort((left, right) => left.depth - right.depth)
      for (const point of projected) {
        const star = point.star
        const reveal = clamp((revealElapsed - star.revealAt) / 720, 0, 1)
        if (reveal <= 0) continue
        const easedReveal = 1 - Math.pow(1 - reveal, 3)
        const pulse = 1 + Math.sin(time / 1250 + star.phase) * 0.1
        const isSelected = selected === star.id
        const isHovered = hover === star.id
        const depthFade = 0.46 + ((point.depth + 1) / 2) * 0.54
        const starRadius =
          star.radius *
          (1.4 + star.importance * 0.4) *
          point.scale *
          pulse *
          easedReveal *
          (isHovered ? 1.5 : 1)

        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha =
          ((star.layer <= 2 ? 0.16 : 0.3) + depthFade * 0.4) *
          easedReveal *
          (dark ? 1 : 1.45)
        ctx.fillStyle = star.color
        ctx.beginPath()
        ctx.arc(point.x, point.y, Math.max(0.8, starRadius), 0, Math.PI * 2)
        ctx.fill()

        // 每颗星都带一圈柔光，层级越低越淡；hover / 选中时再额外点亮。
        if (stars.length <= 900) {
          const halo =
            star.layer >= 5
              ? glowSprites.core
              : star.layer >= 4
                ? glowSprites.important
                : glowSprites.normal
          const haloSize = starRadius * 10
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha =
            (star.layer >= 4 ? 0.18 : star.layer >= 3 ? 0.1 : 0.05) *
            depthFade *
            easedReveal
          ctx.drawImage(
            halo,
            point.x - haloSize / 2,
            point.y - haloSize / 2,
            haloSize,
            haloSize,
          )
          ctx.globalCompositeOperation = 'source-over'
        }

        // 白热星芯：让点有个亮点中心，而不是一块纯色
        if (star.layer >= 3) {
          ctx.globalAlpha = 0.32 * depthFade * easedReveal
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(point.x, point.y, Math.max(0.5, starRadius * 0.42), 0, Math.PI * 2)
          ctx.fill()
        }

        if (isSelected || isHovered) {
          const sprite =
            star.layer >= 5
              ? glowSprites.core
              : star.layer >= 4
                ? glowSprites.important
                : star.layer >= 3
                  ? glowSprites.general
                  : glowSprites.normal
          const glowSize = starRadius * 8
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = (isSelected ? 0.42 : 0.24) * easedReveal
          ctx.drawImage(
            sprite,
            point.x - glowSize / 2,
            point.y - glowSize / 2,
            glowSize,
            glowSize,
          )
          ctx.globalCompositeOperation = 'source-over'
          ctx.strokeStyle = dark ? '#ffffff' : '#0f172a'
          ctx.globalAlpha = 0.58
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(point.x, point.y, starRadius * 3.2, 0, Math.PI * 2)
          ctx.stroke()
        }
      }

      // 角色核心：零记忆时它就是整张图里唯一的点。
      ctx.globalCompositeOperation = 'lighter'
      const corePulse = 1 + Math.sin(time / 1800) * 0.09
      const coreRadius = (stars.length === 0 ? 6.2 : 5.1) * corePulse * Math.sqrt(view.zoom)
      const coreGlow = coreRadius * 16
      ctx.globalAlpha = 0.95 * brightnessFactor
      ctx.drawImage(
        glowSprites.normal,
        coreX - coreGlow / 2,
        coreY - coreGlow / 2,
        coreGlow,
        coreGlow,
      )
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      if (avatarRef.current?.complete) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(coreX, coreY, coreRadius, 0, Math.PI * 2)
        ctx.clip()
        ctx.drawImage(
          avatarRef.current,
          coreX - coreRadius,
          coreY - coreRadius,
          coreRadius * 2,
          coreRadius * 2,
        )
        ctx.restore()
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.98)'
        ctx.beginPath()
        ctx.arc(coreX, coreY, coreRadius * 0.58, 0, Math.PI * 2)
        ctx.fill()
      }

      // 记忆内容默认隐藏，只在用户悬浮或选中节点时显示。
      const labels = (() => {
        const focused = projected
          .filter(
            (point) =>
              (selected === point.star.id || hover === point.star.id) &&
              (point.depth > -0.25 || selected === point.star.id),
          )
          .sort((left, right) => right.depth - left.depth)
          .slice(0, 2)
        // 海面上漂浮的内容标签：取最靠前的几颗，并保持间距，避免文字叠在一起。
        const ambient = projected
          .filter(
            (point) =>
              point.depth > 0.58 &&
              !focused.some((item) => item.star.id === point.star.id),
          )
          .sort((left, right) => right.depth - left.depth)

        const chosen: typeof projected = []
        const tryAdd = (point: (typeof projected)[number]) => {
          if (chosen.length >= 4) return
          if (
            chosen.some(
              (item) =>
                Math.abs(item.x - point.x) < 190 &&
                Math.abs(item.y - point.y) < 36,
            )
          ) {
            return
          }
          chosen.push(point)
        }
        focused.forEach(tryAdd)
        ambient.forEach(tryAdd)
        return chosen
      })()

      ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif'
      ctx.textBaseline = 'middle'
      for (const point of labels) {
        const focused = selected === point.star.id || hover === point.star.id
        ctx.globalAlpha = focused ? 0.95 : 0.4
        const text = point.star.label
        const textWidth = Math.min(176, ctx.measureText(text).width)
        const pillWidth = textWidth + 16
        const pillHeight = 22
        const x = clamp(point.x + 10, 8, width - pillWidth - 8)
        const y = clamp(point.y - pillHeight - 6, 8, height - pillHeight - 8)
        ctx.fillStyle = dark ? 'rgba(8,11,16,0.88)' : 'rgba(255,255,255,0.92)'
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.24)' : 'rgba(100,116,139,0.22)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x, y, pillWidth, pillHeight, 7)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a'
        ctx.fillText(text, x + 8, y + pillHeight / 2, textWidth)
      }
      ctx.globalAlpha = 1

      // 每个球始终保留分类名称，放大后仍能分辨四类记忆。
      ctx.font = '600 11px "Segoe UI", "Microsoft YaHei", sans-serif'
      // 记忆海不挂球体标签，数量已经在左上角标题里；单球模式才保留分类胶囊。
      if (mode === 'single') {
      for (const orb of orbsRef.current) {
        const center = project(
          orb.center.x,
          orb.center.y,
          orb.center.z,
          width,
          height,
          view,
          growth,
        )
        const orbRadius = Math.max(18, orb.radius * worldScale * 1.24)
        const text = `${orb.label} · ${orb.count}`
        const textWidth = ctx.measureText(text).width
        const pillWidth = textWidth + 16
        const preferredY = center.y - orbRadius - 29
        const placeBeside = mode !== 'single' && preferredY < 150
        const x = clamp(
          placeBeside
            ? center.x + orbRadius + 12
            : center.x - pillWidth / 2,
          8,
          width - pillWidth - 8,
        )
        const y = clamp(
          mode === 'single'
            ? center.y + orbRadius + 12
            : placeBeside
              ? center.y - 10
              : preferredY,
          8,
          height - 28,
        )
        ctx.fillStyle = dark ? 'rgba(5,8,13,0.82)' : 'rgba(255,255,255,0.9)'
        ctx.strokeStyle = `${orb.color}55`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(x, y, pillWidth, 21, 7)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = orb.color
        ctx.fillText(text, x + 8, y + 10.5)
      }
      }

      frame = requestAnimationFrame(render)
    }

    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [glowSprites, maturityTarget, mode, project, projectLayout, stars.length])

  const pointerToStar = useCallback(
    (clientX: number, clientY: number) => {
      const host = hostRef.current
      if (!host) return null
      const rect = host.getBoundingClientRect()
      const width = rect.width
      const height = rect.height
      const projected = projectLayout(width, height, growthRef.current)
      const px = clientX - rect.left
      const py = clientY - rect.top
      let best: { id: string; distance: number } | null = null
      for (const point of projected) {
        const hitRadius = Math.max(9, point.star.radius * point.scale * 2.8)
        const distance = Math.hypot(point.x - px, point.y - py)
        if (distance <= hitRadius && (!best || distance < best.distance)) {
          best = { id: point.star.id, distance }
        }
      }
      return best?.id ?? null
    },
    [projectLayout],
  )

  const pointerToConnection = useCallback(
    (clientX: number, clientY: number): NebulaConnection | null => {
      const host = hostRef.current
      if (!host) return null
      const rect = host.getBoundingClientRect()
      const width = rect.width
      const height = rect.height
      const projected = projectLayout(width, height, growthRef.current)
      const px = clientX - rect.left
      const py = clientY - rect.top
      const threshold = Math.max(10, 14 / viewRef.current.zoom)
      let best: { connection: NebulaConnection; distance: number } | null = null

      for (const edge of edgesRef.current) {
        const left = projected[edge.a]
        const right = projected[edge.b]
        if (!left || !right) continue
        const midX = (left.x + right.x) / 2
        const midY = (left.y + right.y) / 2
        const bend =
          edge.kind === 'relation'
            ? 0.13
            : edge.kind === 'hierarchy'
              ? 0.08
              : 0.035
        const controlX = midX + (right.y - left.y) * bend
        const controlY = midY + (left.x - right.x) * bend

        let distance = Number.POSITIVE_INFINITY
        for (let step = 0; step <= 20; step += 1) {
          const t = step / 20
          const inverse = 1 - t
          const x =
            inverse * inverse * left.x +
            2 * inverse * t * controlX +
            t * t * right.x
          const y =
            inverse * inverse * left.y +
            2 * inverse * t * controlY +
            t * t * right.y
          distance = Math.min(distance, Math.hypot(x - px, y - py))
        }
        if (distance > threshold || (best && distance >= best.distance)) continue

        const from =
          left.star.importance >= right.star.importance ? left.star : right.star
        const to = from === left.star ? right.star : left.star
        best = {
          connection: { fromId: from.id, toId: to.id },
          distance,
        }
      }

      return best?.connection ?? null
    },
    [projectLayout],
  )

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const zoom = clamp(
        viewRef.current.zoom * Math.exp(-event.deltaY * 0.00125),
        MIN_ZOOM,
        MAX_ZOOM,
      )
      viewRef.current = { ...viewRef.current, zoom }
      lastInteractionRef.current = performance.now()
      setZoomPercent(Math.round(zoom * 100))
    }
    host.addEventListener('wheel', onWheel, { passive: false })
    return () => host.removeEventListener('wheel', onWheel)
  }, [])

  const setZoom = (next: number) => {
    const zoom = clamp(next, MIN_ZOOM, MAX_ZOOM)
    viewRef.current = { ...viewRef.current, zoom }
    lastInteractionRef.current = performance.now()
    setZoomPercent(Math.round(zoom * 100))
  }

  return (
    <div
      ref={hostRef}
      className={`absolute inset-0 touch-none ${
        hovered || hoveredConnection
          ? 'cursor-pointer'
          : 'cursor-grab active:cursor-grabbing'
      }`}
      onPointerDown={(event) => {
        const moveMode =
          interactionMode === 'move' ||
          event.button === 1 ||
          event.button === 2 ||
          event.shiftKey
        dragRef.current = {
          active: true,
          sx: event.clientX,
          sy: event.clientY,
          yaw: viewRef.current.yaw,
          pitch: viewRef.current.pitch,
          x: viewRef.current.x,
          y: viewRef.current.y,
          mode: moveMode ? 'move' : 'rotate',
          button: event.button,
          moved: false,
        }
        lastInteractionRef.current = performance.now()
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current
        if (drag.active) {
          const dx = event.clientX - drag.sx
          const dy = event.clientY - drag.sy
          if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true
          viewRef.current =
            drag.mode === 'move'
              ? { ...viewRef.current, x: drag.x + dx, y: drag.y + dy }
              : {
                  ...viewRef.current,
                  yaw: drag.yaw + dx * 0.0072,
                  pitch: clamp(drag.pitch - dy * 0.0062, -1.28, 1.28),
                }
          lastInteractionRef.current = performance.now()
        } else {
          const id = pointerToStar(event.clientX, event.clientY)
          const connection = id
            ? null
            : pointerToConnection(event.clientX, event.clientY)
          setHovered((current) => (current === id ? current : id))
          setHoveredConnection((current) =>
            current?.fromId === connection?.fromId &&
            current?.toId === connection?.toId
              ? current
              : connection,
          )
        }
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current
        drag.active = false
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        if (!drag.moved && drag.button === 0) {
          const id = pointerToStar(event.clientX, event.clientY)
          if (id) {
            onSelectConnection(null)
            onSelect(id !== selectedId ? id : null)
          } else {
            const connection = pointerToConnection(event.clientX, event.clientY)
            onSelect(null)
            onSelectConnection(connection)
          }
        }
        lastInteractionRef.current = performance.now()
      }}
      onPointerLeave={() => {
        setHovered(null)
        setHoveredConnection(null)
      }}
      onContextMenu={(event) => event.preventDefault()}
      onDoubleClick={() => {
        viewRef.current = { yaw: -0.42, pitch: 0.26, zoom: 1, x: 0, y: 0 }
        setZoomPercent(100)
        lastInteractionRef.current = performance.now()
      }}
      aria-label={`${coreLabel} 的三维记忆星图`}
      role="img"
    >
      <canvas ref={canvasRef} className="size-full" />

      <div
        className="absolute bottom-5 right-5 flex items-center gap-1.5 rounded-xl border border-(--color-border) bg-(--color-bg-secondary)/90 p-1.5 backdrop-blur-md"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          title="拖拽旋转"
          onClick={() => setInteractionMode('rotate')}
          className={`flex size-7 cursor-pointer items-center justify-center rounded-md ${
            interactionMode === 'rotate'
              ? 'bg-(--color-accent)/14 text-(--color-accent)'
              : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
          }`}
        >
          <RotateCw className="size-3.5" />
        </button>
        <button
          type="button"
          title="拖拽移动"
          onClick={() => setInteractionMode('move')}
          className={`flex size-7 cursor-pointer items-center justify-center rounded-md ${
            interactionMode === 'move'
              ? 'bg-(--color-accent)/14 text-(--color-accent)'
              : 'text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)'
          }`}
        >
          <Move className="size-3.5" />
        </button>
        <span className="mx-0.5 h-4 w-px bg-(--color-border)" />
        <button
          type="button"
          title="缩小"
          onClick={() => setZoom(viewRef.current.zoom / 1.25)}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <Minus className="size-3.5" />
        </button>
        <span className="min-w-10 text-center text-[11px] tabular-nums text-(--color-text-secondary)">
          {zoomPercent}%
        </span>
        <button
          type="button"
          title="放大查看记忆细节"
          onClick={() => setZoom(viewRef.current.zoom * 1.25)}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <Plus className="size-3.5" />
        </button>
        <button
          type="button"
          title="复位视角"
          onClick={() => {
            viewRef.current = { yaw: -0.42, pitch: 0.26, zoom: 1, x: 0, y: 0 }
            setZoomPercent(100)
            lastInteractionRef.current = performance.now()
          }}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
        >
          <RotateCcw className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
