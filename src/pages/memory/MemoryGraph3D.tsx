import { useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph3D, { type ForceGraph3DInstance } from '3d-force-graph'
import * as THREE from 'three'

import { attachUrl } from '@/utils/attach'

import type {
  CoreModule,
  NebulaConnection,
  NebulaStar,
  NebulaViewMode,
} from './MemoryCore'

export type { CoreModule, NebulaConnection, NebulaStar, NebulaViewMode }

/**
 * 记忆海（Three.js + 3d-force-graph）。
 *
 * 之前是自己手写透视投影的 canvas，后来换手写 WebGL，粒子和相机都得自己维护。
 * 现在直接用 3d-force-graph：它内部就是 three.js + d3-force，
 * 方向性粒子（沿连线跑的光点）、轨道相机、节点拖拽都是现成的，
 * 我们只管「位置有意义」和「配色」这两件真正属于业务的事。
 *
 * 位置含义没变：
 * - 脑区决定在球面上的哪一瓣（同域成簇，看起来像神经网络的分区）
 * - 创建时间决定离簇心多远（越久远越靠外）
 * - 显式双链可以跨簇，作为长纤维
 * 位置算好之后关掉力学模拟（cooldownTicks(0)），免得布局抖成一团。
 */

/** 四类脑区的主色。深色底下提亮，浅色底下压深。 */
const SYSTEM_COLOR: Record<string, { dark: [number, number, number]; light: [number, number, number] }> = {
  neural: { dark: [125, 190, 255], light: [37, 99, 235] },
  cognitive: { dark: [94, 234, 178], light: [5, 150, 105] },
  emotional: { dark: [255, 176, 106], light: [217, 119, 6] },
  behavioral: { dark: [186, 160, 255], light: [124, 58, 237] },
}

const FALLBACK_COLOR = { dark: [150, 160, 190], light: [100, 116, 139] } as const

/** 时间分层：最近的在簇心，最久的最外。 */
const LAYERS = [
  { shell: 0.72, alpha: 1 },
  { shell: 1, alpha: 0.86 },
  { shell: 1.3, alpha: 0.62 },
] as const

/** 布局坐标很小，乘一下换成 three 世界里好看的尺度 */
const WORLD_SCALE = 42

const SYSTEM_DIRECTION: Record<string, [number, number, number]> = {
  neural: [0.82, 0.3, -0.3],
  cognitive: [-0.66, 0.5, 0.5],
  emotional: [0.1, -0.5, 0.86],
  behavioral: [-0.3, 0.78, -0.6],
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return (value >>> 0) / 4294967295
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

const normalize = (vector: [number, number, number]): [number, number, number] => {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

const cross = (
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

interface StarNode {
  id: string
  kind: 'star'
  label: string
  module?: string
  color: [number, number, number]
  importance: number
  layer: number
  x: number
  y: number
  z: number
}

interface RegionNode {
  id: string
  kind: 'region'
  label: string
  color: [number, number, number]
  count: number
  x: number
  y: number
  z: number
  fx: number
  fy: number
  fz: number
}

type GraphNode = RegionNode | StarNode

interface GraphLink {
  source: string
  target: string
  weight: number
  color: string
}

interface GraphData {
  nodes: GraphNode[]
  links: GraphLink[]
  starCount: number
}

/** 数据 → 位置。纯计算，不碰 WebGL。 */
function buildGraph(
  stars: NebulaStar[],
  modules: CoreModule[],
  theme: 'dark' | 'light',
  mode: NebulaViewMode,
): GraphData {
  const domains = modules.filter((item) => item.count > 0)
  const domainIndex = new Map(domains.map((item, index) => [item.key, index]))
  const spread = mode === 'multi' ? 1.12 : 1

  // 按时间从新到旧分层
  const ordered = [...stars].sort((left, right) => {
    const la = left.createdAt ? Date.parse(left.createdAt) : Number.NaN
    const ra = right.createdAt ? Date.parse(right.createdAt) : Number.NaN
    if (!Number.isFinite(la) && !Number.isFinite(ra)) return 0
    if (!Number.isFinite(la)) return 1
    if (!Number.isFinite(ra)) return -1
    return ra - la
  })
  const layerOf = new Map<string, number>()
  const firstBoundary = Math.round(ordered.length * 0.16)
  const secondBoundary = Math.round(ordered.length * 0.56)
  ordered.forEach((star, index) => {
    layerOf.set(star.id, index < firstBoundary ? 0 : index < secondBoundary ? 1 : 2)
  })

  const colorOf = (system: string) => {
    const palette = SYSTEM_COLOR[system] ?? FALLBACK_COLOR
    return (palette[theme] ?? FALLBACK_COLOR[theme]) as [number, number, number]
  }

  // 每个子脑区一个球心：围着所属系统的方向散开，半径各不相同，才有前后层次
  const systemTotals = new Map<string, number>()
  for (const domain of domains) {
    const system = domain.system ?? 'neural'
    systemTotals.set(system, (systemTotals.get(system) ?? 0) + 1)
  }

  const moduleCenters = new Map<string, [number, number, number]>()
  const systemSeen = new Map<string, number>()
  domains.forEach((domain, index) => {
    const system = domain.system ?? 'neural'
    const seen = systemSeen.get(system) ?? 0
    systemSeen.set(system, seen + 1)
    const totalInSystem = Math.max(1, systemTotals.get(system) ?? 1)

    const direction = normalize(SYSTEM_DIRECTION[system] ?? SYSTEM_DIRECTION.neural!)
    const up: [number, number, number] = Math.abs(direction[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    const right = normalize(cross(direction, up))
    const upNormal = normalize(cross(right, direction))

    const angle = (seen / totalInSystem) * Math.PI * 2 + index * 0.41
    const ring = 0.5
    const radius = (0.62 + hash(`${domain.key}:r`) * 0.55) * spread

    moduleCenters.set(domain.key, [
      (direction[0] + (right[0] * Math.cos(angle) + upNormal[0] * Math.sin(angle)) * ring) *
        radius *
        WORLD_SCALE,
      (direction[1] + (right[1] * Math.cos(angle) + upNormal[1] * Math.sin(angle)) * ring) *
        radius *
        WORLD_SCALE,
      (direction[2] + (right[2] * Math.cos(angle) + upNormal[2] * Math.sin(angle)) * ring) *
        radius *
        WORLD_SCALE,
    ])
  })

  const moduleMembers = new Map<string, number>()
  for (const star of stars) {
    const key = star.module ?? '__core__'
    moduleMembers.set(key, (moduleMembers.get(key) ?? 0) + 1)
  }

  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const memberSeen = new Map<string, number>()

  const starNodes: StarNode[] = stars.map((star) => {
    const key = star.module ?? '__core__'
    const layer = layerOf.get(star.id) ?? 1
    const domain = star.module ? domainIndex.get(star.module) : undefined
    const system =
      domain !== undefined ? (domains[domain]?.system ?? 'neural') : 'neural'

    const center = moduleCenters.get(key) ?? [0, 0, 0]
    const memberIndex = memberSeen.get(key) ?? 0
    memberSeen.set(key, memberIndex + 1)
    const memberTotal = Math.max(1, moduleMembers.get(key) ?? 1)

    // 簇内按斐波那契球面铺开，越新的记忆越靠簇心
    const t = (memberIndex + 0.5) / memberTotal
    const phi = Math.acos(clamp(1 - 2 * t, -1, 1))
    const theta = goldenAngle * memberIndex
    const shell =
      (0.3 + hash(`${star.id}:r`) * 0.22) * LAYERS[layer]!.shell * WORLD_SCALE

    return {
      id: star.id,
      kind: 'star',
      label: star.label ?? '',
      module: star.module,
      color: colorOf(system),
      importance: clamp(star.importance || 1, 1, 4),
      layer,
      x: center[0]! + Math.sin(phi) * Math.cos(theta) * shell,
      y: center[1]! + Math.cos(phi) * shell,
      z: center[2]! + Math.sin(phi) * Math.sin(theta) * shell,
    }
  })

  const regionNodes: RegionNode[] = domains.map((domain) => {
    const center = moduleCenters.get(domain.key) ?? [0, 0, 0]
    const direction = normalize([
      center[0] ?? 0,
      center[1] ?? 0,
      center[2] ?? 0,
    ])
    const radius = Math.hypot(center[0] ?? 0, center[1] ?? 0, center[2] ?? 0) + 22
    return {
      id: `region:${domain.key}`,
      kind: 'region',
      label: domain.label,
      color: colorOf(domain.system ?? 'neural'),
      count: moduleMembers.get(domain.key) ?? 0,
      x: direction[0] * radius,
      y: direction[1] * radius,
      z: direction[2] * radius,
      // 钉住，力学模拟不会把标签拽走
      fx: direction[0] * radius,
      fy: direction[1] * radius,
      fz: direction[2] * radius,
    }
  })

  /* 连线：簇内最近 3 个 + 同类相邻簇的纤维 + 显式双链 */
  const links: GraphLink[] = []
  const seenPair = new Set<string>()
  const byId = new Map(starNodes.map((node) => [node.id, node]))

  const pushLink = (aId: string, bId: string, weight: number, withParticles: boolean) => {
    if (aId === bId) return
    const key = aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`
    if (seenPair.has(key)) return
    const a = byId.get(aId)
    const b = byId.get(bId)
    if (!a || !b) return
    seenPair.add(key)
    const color = a.color
    links.push({
      source: aId,
      target: bId,
      weight: withParticles ? weight : weight * 0.6,
      color: `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${0.16 + weight * 0.4})`,
    })
  }

  const byModule = new Map<string, StarNode[]>()
  for (const node of starNodes) {
    const key = node.module ?? '__core__'
    const list = byModule.get(key)
    if (list) list.push(node)
    else byModule.set(key, [node])
  }

  for (const [, members] of byModule) {
    for (const node of members) {
      const nearest = members
        .filter((other) => other.id !== node.id)
        .map((other) => ({
          id: other.id,
          distance: Math.hypot(node.x - other.x, node.y - other.y, node.z - other.z),
        }))
        .sort((left, right) => left.distance - right.distance)
        .slice(0, 3)
      for (const item of nearest) {
        pushLink(node.id, item.id, clamp(1 - item.distance / 26, 0.3, 1), true)
      }
    }
  }

  // 同类系统里相邻两簇之间的纤维，让几团连成一张网
  const moduleEntries = [...byModule.entries()]
  for (let i = 0; i < moduleEntries.length; i += 1) {
    for (let j = i + 1; j < moduleEntries.length; j += 1) {
      const [keyA, listA] = moduleEntries[i]!
      const [keyB, listB] = moduleEntries[j]!
      const systemA = domains.find((item) => item.key === keyA)?.system
      const systemB = domains.find((item) => item.key === keyB)?.system
      if (!systemA || systemA !== systemB) continue

      const pairs: Array<{ a: string; b: string; distance: number }> = []
      for (const pointA of listA) {
        for (const pointB of listB) {
          pairs.push({
            a: pointA.id,
            b: pointB.id,
            distance: Math.hypot(
              pointA.x - pointB.x,
              pointA.y - pointB.y,
              pointA.z - pointB.z,
            ),
          })
        }
      }
      pairs
        .sort((left, right) => left.distance - right.distance)
        .slice(0, 2)
        .forEach((pair) => pushLink(pair.a, pair.b, 0.4, false))
    }
  }

  for (const star of stars) {
    for (const target of star.connections ?? []) {
      pushLink(star.id, target, 0.9, true)
    }
  }

  return {
    nodes: [...starNodes, ...regionNodes],
    links,
    starCount: starNodes.length,
  }
}

/** 圆点光晕贴图 */
function makeGlowTexture(): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    )
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.3, 'rgba(255,255,255,0.6)')
    gradient.addColorStop(0.65, 'rgba(255,255,255,0.12)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** 选中环贴图 */
function makeRingTexture(): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    context.strokeStyle = 'rgba(255,255,255,0.95)'
    context.lineWidth = 4
    context.beginPath()
    context.arc(size / 2, size / 2, size / 2 - 10, 0, Math.PI * 2)
    context.stroke()
    context.strokeStyle = 'rgba(255,255,255,0.25)'
    context.lineWidth = 12
    context.beginPath()
    context.arc(size / 2, size / 2, size / 2 - 10, 0, Math.PI * 2)
    context.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** 脑区文字贴图：白字，用 Sprite 挂在簇外面，随相机转向 */
function makeTextTexture(label: string, color: [number, number, number]): THREE.Texture {
  const fontSize = 44
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  const font = `600 ${fontSize}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`
  if (context) {
    context.font = font
    const width = Math.ceil(context.measureText(label).width) + 24
    canvas.width = width
    canvas.height = fontSize + 20
    const draw = canvas.getContext('2d')
    if (draw) {
      draw.font = font
      draw.textAlign = 'center'
      draw.textBaseline = 'middle'
      draw.shadowColor = 'rgba(0,0,0,0.85)'
      draw.shadowBlur = 10
      draw.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`
      draw.fillText(label, canvas.width / 2, canvas.height / 2)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

interface MemoryGraph3DProps {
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

export default function MemoryGraph3D({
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
}: MemoryGraph3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<{ label: string; x: number; y: number } | null>(null)

  const graphData = useMemo(
    () => buildGraph(stars, modules, theme, mode),
    [stars, modules, theme, mode],
  )

  const graphRef = useRef<ForceGraph3DInstance | null>(null)
  /** nodeThreeObject 的访问器：刷新节点外观时原样再传一次 */
  const nodeObjectAccessorRef = useRef<((node: GraphNode) => THREE.Object3D) | null>(null)
  /** 选中状态供 nodeThreeObject 读取，避免重建整张图 */
  const selectionRef = useRef<{ selected: string | null; chain: Set<string> }>({
    selected: null,
    chain: new Set(),
  })
  const refreshRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) {
      return
    }

    const isDark = theme === 'dark'
    const glow = makeGlowTexture()
    const ring = makeRingTexture()

    /** 节点长什么样：星点是带光晕的圆点，脑区是文字贴图 */
    const nodeObjectAccessor = (node: GraphNode): THREE.Object3D => {
      if (node.kind === 'region') {
        const texture = makeTextTexture(node.label, node.color)
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            opacity: 0.95,
          }),
        )
        const image = texture.image as { width: number; height: number } | undefined
        const ratio = image ? image.width / image.height : 1
        // 世界坐标里一簇大约 30 单位宽，标签高 7 刚好不压节点
        sprite.scale.set(4.6 * ratio, 4.6, 1)
        return sprite
      }

      const { selected, chain } = selectionRef.current
      const isSelected = node.id === selected
      const inChain = chain.has(node.id)
      const base = 3.1 + node.importance * 1.15
      const scale = base * (isSelected ? 1.6 : inChain ? 1.35 : 1)

      const group = new THREE.Group()
      const dot = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glow,
          color: new THREE.Color(
            node.color[0] / 255,
            node.color[1] / 255,
            node.color[2] / 255,
          ),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: node.layer === 2 ? 0.72 : 1,
        }),
      )
      dot.scale.setScalar(scale)
      group.add(dot)

      if (isSelected) {
        const marker = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: ring,
            color: 0xffffff,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity: 0.9,
          }),
        )
        marker.scale.setScalar(scale * 1.9)
        group.add(marker)
      }

      return group
    }
    nodeObjectAccessorRef.current = nodeObjectAccessor
    const avatarSpace = null as unknown as THREE.Texture

    /*
     * 包的 d.ts 把默认导出声明成了「实例」而不是「工厂」，
     * 运行时它就是工厂（kapsule 的约定），所以这里按真实形状再声明一次。
     */
    const createGraph = ForceGraph3D as unknown as (options?: {
      controlType?: string
    }) => (element: HTMLElement) => ForceGraph3DInstance

    const asNode = (node: unknown) => node as GraphNode
    const asLink = (link: unknown) => link as GraphLink

    const graph = createGraph({ controlType: 'orbit' })(wrap)
      .backgroundColor('rgba(0,0,0,0)')
      .showNavInfo(false)
      .graphData({ nodes: graphData.nodes, links: graphData.links })
      .nodeId('id')
      .nodeVal((node: object) => {
        const data = asNode(node)
        return data.kind === 'star' ? data.importance : 0.4
      })
      // 位置已经算好，关掉力学模拟，省得布局抖
      .cooldownTicks(0)
      .warmupTicks(0)
      .nodeLabel((node: object) => {
        const data = asNode(node)
        return data.kind === 'region'
          ? `${data.label} · ${data.count} 条`
          : data.label.slice(0, 40)
      })
      .linkColor((link: object) => asLink(link).color)
      .linkWidth((link: object) => (asLink(link).weight > 0.85 ? 1.1 : 0.6))
      .linkOpacity(isDark ? 0.55 : 0.42)
      .linkDirectionalParticles((link: object) => {
        const weight = asLink(link).weight
        return weight > 0.55 ? 2 : weight > 0.35 ? 1 : 0
      })
      .linkDirectionalParticleWidth(1.6)
      .linkDirectionalParticleSpeed(0.006)
      .linkDirectionalParticleColor(() =>
        isDark ? 'rgba(220, 240, 255, 0.95)' : 'rgba(30, 64, 175, 0.9)',
      )
      .nodeThreeObject((node: object) => nodeObjectAccessor(asNode(node)))
      .onNodeClick((node: object) => {
        const data = asNode(node)
        if (data.kind !== 'star') return
        onSelectConnection(null)
        onSelect(data.id)
      })
      .onNodeHover((node: object | null) => {
        const data = node ? asNode(node) : null
        if (!data || data.kind !== 'star') {
          setHovered(null)
          wrap.style.cursor = 'grab'
          return
        }
        const coords = graph.graph2ScreenCoords(data.x ?? 0, data.y ?? 0, data.z ?? 0)
        setHovered({
          label: data.label.slice(0, 34) || '记忆',
          x: coords.x,
          y: coords.y,
        })
        wrap.style.cursor = 'pointer'
      })

    graphRef.current = graph

    const resize = () => {
      const width = wrap.clientWidth || 1
      const height = wrap.clientHeight || 1
      graph.width(width).height(height)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)

    // 相机：拉远一点先看全景，再挂上自动旋转
    const controls = graph.controls() as unknown as {
      autoRotate?: boolean
      autoRotateSpeed?: number
      enableDamping?: boolean
      dampingFactor?: number
      minDistance?: number
      maxDistance?: number
      addEventListener?: (type: string, listener: () => void) => void
      removeEventListener?: (type: string, listener: () => void) => void
    }
    controls.autoRotate = true
    controls.autoRotateSpeed = 0.35
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 40
    controls.maxDistance = 460

    graph.cameraPosition({ x: 0, y: 34, z: 178 }, { x: 0, y: 0, z: 0 }, 0)

    // 拖动期间先停自动旋转，松手继续
    const stopRotate = () => {
      controls.autoRotate = false
    }
    const resumeRotate = () => {
      controls.autoRotate = true
    }
    controls.addEventListener?.('start', stopRotate)
    controls.addEventListener?.('end', resumeRotate)

    /** 选中变化时刷新节点的样子，不做整图重建 */
    refreshRef.current = () => {
      const accessor = nodeObjectAccessorRef.current
      if (!accessor) return
      const apply = graph.nodeThreeObject as unknown as (
        value: (node: object) => THREE.Object3D,
      ) => void
      apply((node: object) => accessor(node as GraphNode))
    }

    // 头像：挂在正中心当角色本体
    if (coreAvatar) {
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.src = attachUrl(coreAvatar)
      image.onload = () => {
        const size = 160
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d')
        if (!context) return
        context.save()
        context.beginPath()
        context.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2)
        context.closePath()
        context.clip()
        context.drawImage(image, 0, 0, size, size)
        context.restore()

        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
          }),
        )
        sprite.scale.setScalar(22)
        sprite.position.set(0, 0, 0)
        graph.scene().add(sprite)
        avatarSpace !== null && void avatarSpace
      }
    }

    return () => {
      observer.disconnect()
      controls.removeEventListener?.('start', stopRotate)
      controls.removeEventListener?.('end', resumeRotate)
      graphRef.current = null
      refreshRef.current = () => undefined
      glow.dispose()
      ring.dispose()
      graph.pauseAnimation()
      graph._destructor?.()
      wrap.innerHTML = ''
    }
  }, [coreAvatar, graphData, onSelect, onSelectConnection, theme])

  // 选中/链路变化：只刷新节点外观
  useEffect(() => {
    selectionRef.current = { selected: selectedId, chain: new Set(chainIds) }
    if (selectedConnection) {
      selectionRef.current.chain.add(selectedConnection.fromId)
      selectionRef.current.chain.add(selectedConnection.toId)
    }
    refreshRef.current()
  }, [chainIds, selectedConnection, selectedId])

  const isDark = theme === 'dark'

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden">
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 max-w-[16rem] -translate-x-1/2 -translate-y-full rounded-lg border border-(--color-border) bg-(--color-bg-secondary)/95 px-2 py-1 text-[11px] leading-relaxed text-(--color-text-primary) shadow-lg"
          style={{ left: hovered.x, top: hovered.y - 12 }}
        >
          {hovered.label}
        </div>
      )}

      {mode === 'single' && graphData.starCount === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="text-[12px] text-(--color-text-secondary)">还没有记忆</p>
        </div>
      )}

      {isDark ? null : null}
      <span className="sr-only">{`${coreLabel} 的记忆，共 ${graphData.starCount} 条`}</span>
    </div>
  )
}
