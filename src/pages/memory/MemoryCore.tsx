import { useEffect, useMemo, useRef, useState } from 'react'

import { attachUrl } from '@/utils/attach'

import { buildMemoryLinks } from './memory-links'

/**
 * 记忆海。
 *
 * 参照两个开源实现的做法（3d-memory-sea、记忆海 2.0）：
 * - 真三维：自己算旋转和透视投影，远小近大、按深度排序遮挡，不用 WebGL。
 * - 位置有含义：角度由记忆所属脑区决定（同一片天区的星挨在一起，连成星座），
 *   半径由时间决定（越久远越靠外），高度由 id 哈希散开，避免全压在一个平面上。
 * - 空闲时整片海绕轴缓慢自转，鼠标一碰就停，松开再续。
 * - 只画候选边：同域相邻 + 显式关联，不做全连接。
 *
 * 交互：拖动旋转、滚轮推拉、点星查看、悬停出标签。
 */

export interface NebulaStar {
  id: string
  importance: number
  label?: string
  observationCount?: number
  connections?: string[]
  /** 归属脑区 key；缺省时归到核心 */
  module?: string
  /** 创建时间（决定它在第几层） */
  createdAt?: string | null
}

export type NebulaViewMode = 'single' | 'multi'

export interface NebulaConnection {
  fromId: string
  toId: string
}

export interface CoreModule {
  key: string
  label: string
  system: 'neural' | 'cognitive' | 'emotional' | 'behavioral'
  count: number
}

interface MemoryCoreProps {
  stars: NebulaStar[]
  modules?: CoreModule[]
  mode: NebulaViewMode
  selectedId: string | null
  selectedConnection: NebulaConnection | null
  chainIds?: string[]
  onSelect: (id: string | null) => void
  onSelectConnection: (connection: NebulaConnection | null) => void
  theme: 'dark' | 'light'
  coreLabel: string
  coreAvatar?: string
}

/** 四类脑区的主色。深色底下提亮，浅色底下压深。 */
const SYSTEM_COLOR = {
  neural: { dark: [125, 190, 255], light: [37, 99, 235] },
  cognitive: { dark: [94, 234, 178], light: [5, 150, 105] },
  emotional: { dark: [255, 176, 106], light: [217, 119, 6] },
  behavioral: { dark: [186, 160, 255], light: [124, 58, 237] },
} as const

/** 时间分层：最近的在最里，最久的最外。 */
const LAYERS = [
  { share: 0.16, radius: 0.42, alpha: 1 },
  { share: 0.4, radius: 0.72, alpha: 0.86 },
  { share: 0.44, radius: 1, alpha: 0.62 },
] as const

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return (value >>> 0) / 4294967295
}

function noise(seed: number, salt: number): number {
  const value = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function rgba(color: readonly [number, number, number], alpha: number) {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export default function MemoryCore({
  stars,
  modules = [],
  mode,
  selectedId,
  selectedConnection,
  chainIds = [],
  onSelect,
  onSelectConnection,
  theme,
  coreLabel,
  coreAvatar,
}: MemoryCoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hovered, setHovered] = useState<string | null>(null)
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  const avatarRef = useRef<HTMLImageElement | null>(null)

  /** 相机：yaw/pitch 拖出来的角度，zoom 是滚轮倍率 */
  const cameraRef = useRef({ yaw: -0.5, pitch: 0.42, zoom: 1 })
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  })
  /** 屏幕坐标缓存，命中测试直接用它 */
  const screenRef = useRef<
    Array<{ id: string; x: number; y: number; r: number; front: boolean }>
  >([])

  const dark = theme === 'dark'

  /* ── 尺寸 ─────────────────────────────────────────────────────── */
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setSize({ width: rect.width, height: rect.height })
    })
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  /* ── 头像 ─────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!coreAvatar) {
      avatarRef.current = null
      return
    }
    const image = new Image()
    image.src = attachUrl(coreAvatar)
    image.onload = () => {
      avatarRef.current = image
    }
    image.onerror = () => {
      avatarRef.current = null
    }
  }, [coreAvatar])

  /* ── 数据 → 三维坐标 ──────────────────────────────────────────── */
  const scene = useMemo(() => {
    const domains = modules.filter((item) => item.count > 0)
    const domainIndex = new Map(domains.map((item, index) => [item.key, index]))

    // 按时间从新到旧分层；没有时间的排在中间层，避免全挤到最外圈
    const ordered = [...stars].sort((left, right) => {
      const la = left.createdAt ? Date.parse(left.createdAt) : NaN
      const ra = right.createdAt ? Date.parse(right.createdAt) : NaN
      if (!Number.isFinite(la) && !Number.isFinite(ra)) return 0
      if (!Number.isFinite(la)) return 1
      if (!Number.isFinite(ra)) return -1
      return ra - la
    })
    const layerOf = new Map<string, number>()
    const boundaries = [Math.round(ordered.length * LAYERS[0].share), 0] as number[]
    boundaries[1] = Math.round(ordered.length * (LAYERS[0].share + LAYERS[1].share))
    ordered.forEach((star, index) => {
      layerOf.set(star.id, index < boundaries[0] ? 0 : index < boundaries[1] ? 1 : 2)
    })

    const golden = Math.PI * (3 - Math.sqrt(5))
    const points = stars.map((star, index) => {
      const layer = LAYERS[layerOf.get(star.id) ?? 1]
      const domain = star.module ? domainIndex.get(star.module) : undefined
      /*
       * 角度由脑区决定：同域共用一个基准角，域内按序号散开。
       * 没有归属的星按黄金角铺，看起来也不会挤成一团。
       */
      const baseAngle =
        domain !== undefined
          ? (domain / Math.max(1, domains.length)) * Math.PI * 2 +
            (hash(`${star.id}:a`) - 0.5) * 0.55
          : index * golden
      const radius =
        layer.radius * (0.92 + hash(`${star.id}:r`) * 0.16)
      // 高度散开一点，让海有厚度，不然旋转起来是一条线
      const height = (hash(`${star.id}:y`) - 0.5) * 0.5

      return {
        ...star,
        layer: layerOf.get(star.id) ?? 1,
        layerAlpha: layer.alpha,
        x: Math.cos(baseAngle) * radius,
        y: height,
        z: Math.sin(baseAngle) * radius,
        baseAngle,
        radius,
        size: 1.4 + Math.min(3, Math.max(1, star.importance)) * 0.7,
        color: SYSTEM_COLOR[
          star.module && domains[domain ?? -1]
            ? (domains[domain ?? 0].system as keyof typeof SYSTEM_COLOR)
            : 'neural'
        ],
      }
    })

    const byId = new Map(points.map((point) => [point.id, point]))

    /*
     * 边：先按本地相似度连（同一件事、同一个人、同一种情绪用词会重合），
     * 再把显式声明的关联补进去。相似度低的点自然没有线，不会糊成一张网。
     */
    const similarity = buildMemoryLinks(
      points.map((point) => ({
        id: point.id,
        text: point.label ?? '',
        module: point.module,
        createdAt: point.createdAt,
      })),
      { maxLinks: 5, minScore: 0.08 },
    )

    const edges: Array<{ a: string; b: string; weight: number }> = []
    const seen = new Set<string>()
    const pushEdge = (a: string, b: string, weight: number) => {
      if (a === b) return
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      if (seen.has(key)) return
      seen.add(key)
      edges.push({ a, b, weight })
    }

    for (const link of similarity) {
      pushEdge(link.fromId, link.toId, link.score)
    }
    // 显式关联（Markdown 双链）即便用词不重合也算一条，给个基础权重
    for (const point of points) {
      for (const target of point.connections ?? []) {
        if (byId.has(target)) pushEdge(point.id, target, 0.5)
      }
    }

    /* 脑区锚点：挂在该域最外层的平均方向上，作为星域名 */
    const anchors = domains
      .map((domain, index) => {
        const members = points.filter((point) => point.module === domain.key)
        if (members.length === 0) return null
        let x = 0
        let z = 0
        for (const member of members) {
          x += member.x
          z += member.z
        }
        const length = Math.hypot(x, z) || 1
        const spread = 1.28
        return {
          key: domain.key,
          label: domain.label,
          system: domain.system,
          x: (x / length) * spread,
          y: (hash(domain.key) - 0.5) * 0.35,
          z: (z / length) * spread,
          count: members.length,
          index,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    /* 星尘：固定一层背景微光，让海有底 */
    const dust = Array.from({ length: 420 }, (_, index) => {
      const angle = noise(index + 1, 1) * Math.PI * 2
      const radius = 0.35 + noise(index + 1, 2) * 0.95
      return {
        x: Math.cos(angle) * radius,
        y: (noise(index + 1, 3) - 0.5) * 1.1,
        z: Math.sin(angle) * radius,
        r: 0.3 + noise(index + 1, 4) * 0.7,
        phase: noise(index + 1, 5) * Math.PI * 2,
      }
    })

    return { points, byId, edges, anchors, dust }
  }, [stars, modules])

  const sceneRef = useRef(scene)
  sceneRef.current = scene

  /* ── 渲染 ─────────────────────────────────────────────────────── */
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || size.width === 0) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.floor(size.width * dpr)
    canvas.height = Math.floor(size.height * dpr)
    canvas.style.width = `${size.width}px`
    canvas.style.height = `${size.height}px`
    context.setTransform(dpr, 0, 0, dpr, 0, 0)

    const accent: [number, number, number] = dark ? [110, 231, 183] : [5, 150, 105]
    const ink: [number, number, number] = dark ? [226, 232, 240] : [15, 23, 42]
    const muted: [number, number, number] = dark ? [148, 163, 184] : [100, 116, 139]

    const cx = size.width / 2
    const cy = size.height / 2
    // 世界半径按短边定，保证小窗口里也装得下
    const world = Math.min(size.width, size.height) * 0.36

    let raf = 0
    let last = performance.now()

    const project = (
      point: { x: number; y: number; z: number },
      yaw: number,
      pitch: number,
      zoom: number,
    ) => {
      const cosYaw = Math.cos(yaw)
      const sinYaw = Math.sin(yaw)
      const cosPitch = Math.cos(pitch)
      const sinPitch = Math.sin(pitch)

      // 先绕 Y 轴转（横向拖），再绕 X 轴点（纵向拖）
      const x1 = point.x * cosYaw - point.z * sinYaw
      const z1 = point.x * sinYaw + point.z * cosYaw
      const y2 = point.y * cosPitch - z1 * sinPitch
      const z2 = point.y * sinPitch + z1 * cosPitch

      const distance = 2.5
      const focal = 2.4
      const viewZ = distance - z2
      if (viewZ <= 0.15) return null
      const scale = (focal / viewZ) * zoom

      return {
        sx: cx + x1 * world * scale,
        sy: cy + y2 * world * scale,
        scale,
        depth: z2,
      }
    }

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const current = sceneRef.current
      const camera = cameraRef.current

      if (!reduced && !dragRef.current.active) {
        camera.yaw += dt * 0.02
      }

      context.clearRect(0, 0, size.width, size.height)

      /* 中心辉光 */
      const glow = context.createRadialGradient(cx, cy, 0, cx, cy, world * 1.25)
      glow.addColorStop(0, rgba(accent, dark ? 0.1 : 0.07))
      glow.addColorStop(1, rgba(accent, 0))
      context.fillStyle = glow
      context.beginPath()
      context.arc(cx, cy, world * 1.25, 0, Math.PI * 2)
      context.fill()

      /* 星尘 */
      for (const mote of current.dust) {
        const projected = project(mote, camera.yaw, camera.pitch, camera.zoom)
        if (!projected) continue
        const twinkle = reduced
          ? 1
          : 0.6 + Math.sin(now / 900 + mote.phase) * 0.4
        context.beginPath()
        context.arc(projected.sx, projected.sy, mote.r * projected.scale * 1.6, 0, Math.PI * 2)
        context.fillStyle = rgba(ink, 0.05 + 0.1 * twinkle)
        context.fill()
      }

      const activeSet = new Set(chainIds)
      if (selectedId) activeSet.add(selectedId)
      const hasFocus = activeSet.size > 0 || Boolean(selectedConnection)

      /* 点投影 + 深度排序 */
      const projectedPoints = current.points
        .map((point) => ({
          point,
          screen: project(point, camera.yaw, camera.pitch, camera.zoom),
        }))
        .filter(
          (entry): entry is { point: (typeof current.points)[number]; screen: NonNullable<ReturnType<typeof project>> } =>
            entry.screen !== null,
        )
        .sort((left, right) => left.screen.depth - right.screen.depth)

      const screenById = new Map(
        projectedPoints.map((entry) => [entry.point.id, entry.screen]),
      )

      /* 边：远的一侧先画，保证近的星压在上面 */
      for (const edge of current.edges) {
        const from = screenById.get(edge.a)
        const to = screenById.get(edge.b)
        if (!from || !to) continue
        const highlighted =
          !hasFocus || (activeSet.has(edge.a) && activeSet.has(edge.b))
        const depthAlpha = clamp((from.scale + to.scale) * 0.55, 0.2, 1)
        // 越相关越亮：0.12 的弱关联几乎看不见，0.6 以上才明显
        const strength = clamp((edge.weight - 0.1) * 2.4, 0.15, 1)
        context.beginPath()
        context.moveTo(from.sx, from.sy)
        context.lineTo(to.sx, to.sy)
        context.strokeStyle = rgba(
          highlighted && hasFocus ? accent : ink,
          (highlighted ? (hasFocus ? 0.5 : 0.24) : 0.05) * strength * depthAlpha,
        )
        context.lineWidth = highlighted && hasFocus ? 0.8 + strength * 0.7 : 0.6
        context.stroke()
      }

      /* 星域名：位置固定投影，不参与遮挡排序，永远压在星点之上 */
      for (const anchor of current.anchors) {
        const projected = project(anchor, camera.yaw, camera.pitch, camera.zoom)
        if (!projected) continue
        const color = SYSTEM_COLOR[anchor.system][dark ? 'dark' : 'light']
        const active = hovered === `module:${anchor.key}`
        const alpha = clamp(projected.scale * 1.5, 0.25, 0.85)
        context.font = '500 10.5px -apple-system, "PingFang SC", system-ui, sans-serif'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.lineWidth = 3
        context.strokeStyle = dark ? 'rgba(5,8,11,0.86)' : 'rgba(255,255,255,0.9)'
        context.strokeText(anchor.label, projected.sx, projected.sy)
        context.fillStyle = rgba(color, active ? 0.98 : alpha)
        context.fillText(anchor.label, projected.sx, projected.sy)
      }

      /* 星点 */
      const screenCache: Array<{
        id: string
        x: number
        y: number
        r: number
        front: boolean
      }> = []

      for (const { point, screen } of projectedPoints) {
        const selected = point.id === selectedId
        const inChain = activeSet.has(point.id)
        const dim = hasFocus && !selected && !inChain
        const hover = hovered === point.id
        const palette = point.color[dark ? 'dark' : 'light']
        const depthAlpha = clamp((screen.scale - 0.2) * 2.1, 0.28, 1)
        const radius =
          point.size * screen.scale * 1.9 * (selected || hover ? 1.35 : 1)

        if (selected || hover) {
          const halo = context.createRadialGradient(
            screen.sx,
            screen.sy,
            0,
            screen.sx,
            screen.sy,
            radius * 6,
          )
          halo.addColorStop(0, rgba(palette, 0.34))
          halo.addColorStop(1, rgba(palette, 0))
          context.fillStyle = halo
          context.beginPath()
          context.arc(screen.sx, screen.sy, radius * 6, 0, Math.PI * 2)
          context.fill()
        }

        context.beginPath()
        context.arc(screen.sx, screen.sy, radius, 0, Math.PI * 2)
        context.fillStyle = rgba(
          palette,
          (dim ? 0.16 : 0.9) * point.layerAlpha * depthAlpha,
        )
        context.fill()

        if (selected || inChain) {
          context.beginPath()
          context.arc(screen.sx, screen.sy, radius + 4, 0, Math.PI * 2)
          context.strokeStyle = rgba(accent, selected ? 0.9 : 0.4)
          context.lineWidth = 1
          context.stroke()
        }

        screenCache.push({
          id: point.id,
          x: screen.sx,
          y: screen.sy,
          r: Math.max(radius, 4),
          front: screen.depth > 0,
        })
      }
      screenRef.current = screenCache

      /* 核心：角色本人，永远在最前 */
      const coreGlow = context.createRadialGradient(cx, cy, 0, cx, cy, 48)
      coreGlow.addColorStop(0, rgba(accent, dark ? 0.3 : 0.2))
      coreGlow.addColorStop(1, rgba(accent, 0))
      context.fillStyle = coreGlow
      context.beginPath()
      context.arc(cx, cy, 48, 0, Math.PI * 2)
      context.fill()

      const avatar = avatarRef.current
      context.save()
      context.beginPath()
      context.arc(cx, cy, 15, 0, Math.PI * 2)
      context.closePath()
      context.fillStyle = dark ? 'rgba(5,8,11,0.95)' : 'rgba(255,255,255,0.97)'
      context.fill()
      if (avatar) {
        context.save()
        context.clip()
        context.drawImage(avatar, cx - 15, cy - 15, 30, 30)
        context.restore()
      }
      context.strokeStyle = rgba(accent, 0.85)
      context.lineWidth = 1.2
      context.stroke()
      context.restore()
      if (!avatar) {
        context.fillStyle = rgba(ink, 0.92)
        context.font = '600 10.5px -apple-system, "PingFang SC", system-ui, sans-serif'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(coreLabel.slice(0, 2), cx, cy)
      }

      /* 悬停标签 */
      const pointer = pointerRef.current
      const hoverPoint = current.points.find((point) => point.id === hovered)
      if (pointer && hoverPoint?.label) {
        const text = hoverPoint.label.slice(0, 26)
        context.font = '11px -apple-system, "PingFang SC", system-ui, sans-serif'
        const textWidth = context.measureText(text).width + 16
        const x = Math.min(Math.max(8, pointer.x + 12), size.width - textWidth - 8)
        const y = Math.max(8, pointer.y - 30)
        context.fillStyle = dark ? 'rgba(8,12,17,0.95)' : 'rgba(255,255,255,0.97)'
        context.strokeStyle = rgba(ink, 0.14)
        context.lineWidth = 1
        context.beginPath()
        context.roundRect(x, y, textWidth, 22, 6)
        context.fill()
        context.stroke()
        context.fillStyle = rgba(ink, 0.88)
        context.textAlign = 'left'
        context.textBaseline = 'middle'
        context.fillText(text, x + 8, y + 11)
      }

      /* 时间刻度：内圈最近，外圈最早 */
      const legendX = 22
      const legendTop = size.height / 2 - 44
      const legendHeight = 88
      const legend = context.createLinearGradient(legendX, legendTop, legendX, legendTop + legendHeight)
      legend.addColorStop(0, rgba(accent, 0.55))
      legend.addColorStop(1, rgba(ink, 0.06))
      context.fillStyle = legend
      context.fillRect(legendX, legendTop, 1.4, legendHeight)
      context.font = '10px -apple-system, "PingFang SC", system-ui, sans-serif'
      context.textAlign = 'left'
      context.textBaseline = 'middle'
      context.fillStyle = rgba(muted, 0.75)
      context.fillText('最近', legendX + 7, legendTop)
      context.fillText('更早', legendX + 7, legendTop + legendHeight)

      const stamped = current.points
        .map((point) => point.createdAt)
        .filter((value): value is string => Boolean(value))
        .map((value) => Date.parse(value))
        .filter((value) => Number.isFinite(value))
      if (stamped.length > 0) {
        const min = new Date(Math.min(...stamped))
        const max = new Date(Math.max(...stamped))
        context.fillStyle = rgba(muted, 0.6)
        context.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
        context.textAlign = 'left'
        context.fillText(
          `${min.toISOString().slice(0, 10)} → ${max.toISOString().slice(0, 10)}`,
          22,
          size.height - 18,
        )
      }

      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [size, dark, selectedId, selectedConnection, chainIds, hovered, coreLabel])

  /* ── 交互 ─────────────────────────────────────────────────────── */
  const hitTest = (x: number, y: number): string | null => {
    // 从近到远找，前排的星优先
    const candidates = screenRef.current.filter(
      (item) => (item.x - x) ** 2 + (item.y - y) ** 2 <= item.r ** 2,
    )
    if (candidates.length === 0) return null
    return candidates[candidates.length - 1].id
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    pointerRef.current = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    }

    if (dragRef.current.active) {
      const dx = event.clientX - dragRef.current.x
      const dy = event.clientY - dragRef.current.y
      if (Math.abs(dx) + Math.abs(dy) > 3) dragRef.current.moved = true
      cameraRef.current.yaw += dx * 0.006
      // 俯仰限制在 ±75°，越过就翻面了
      cameraRef.current.pitch = clamp(
        cameraRef.current.pitch + dy * 0.005,
        -1.3,
        1.3,
      )
      dragRef.current.x = event.clientX
      dragRef.current.y = event.clientY
      return
    }

    const hit = hitTest(pointerRef.current.x, pointerRef.current.y)
    setHovered(hit)
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDrag = dragRef.current.moved
    dragRef.current.active = false
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (wasDrag) return

    const rect = event.currentTarget.getBoundingClientRect()
    const hit = hitTest(event.clientX - rect.left, event.clientY - rect.top)
    if (!hit) {
      onSelect(null)
      return
    }
    onSelectConnection(null)
    onSelect(hit)
  }

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    const next = cameraRef.current.zoom * (event.deltaY > 0 ? 0.92 : 1.08)
    cameraRef.current.zoom = clamp(next, 0.55, 2.6)
  }

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          pointerRef.current = null
          setHovered(null)
        }}
        onWheel={handleWheel}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
        role="img"
        aria-label={`${coreLabel} 的记忆海，共 ${stars.length} 条记忆`}
      />
      {mode === 'single' && stars.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="text-[12px] text-(--color-text-secondary)">还没有记忆</p>
        </div>
      )}
    </div>
  )
}
