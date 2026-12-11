import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'

import {
  LAYER_LABEL,
  MODULES,
  MODULE_BY_KEY,
  SYSTEM_LABEL,
  type LoomMemory,
} from '../loom-model'
import { linkKey, type LoomLink } from '../loom-links'

/**
 * 布面：分区是横向布带，时间是一根根竖着的经线，记忆是针脚，关联是跨带走线。
 *
 * 这里只负责画、上报点击和缩放。线的推导、选中状态、编辑结果都由页面持有，
 * 这样「牵线 / 剪断 / 调松紧」改的是同一份数据，刷新后仍然一致。
 *
 * 缩放：滚轮以光标为锚点放大缩小时间轴；Shift + 滚轮横向平移，Alt + 滚轮纵向平移。
 */

export interface DayColumn {
  day: string
  count: number
}

interface LoomProps {
  /** 已过滤、当前要显示的针脚 */
  items: LoomMemory[]
  /** 每个分区的总条数（不受筛选影响），用来显示分区体量 */
  zoneTotals: Record<string, number>
  /** 完整时间域：筛选时经线不跟着动，针脚位置才稳 */
  days: DayColumn[]
  links: LoomLink[]
  selectedId: string | null
  hoverId: string | null
  linkSrcId: string | null
  focusPair: string | null
  focusZone: string | null
  onHover: (id: string | null) => void
  onStitchClick: (id: string) => void
  onThreadClick: (from: string, to: string) => void
  onFocusZone: (zone: string | null) => void
  emptyHint?: string
}

interface Geometry {
  offsets: Record<string, number>
  height: number
}

interface ThreadPath {
  key: string
  from: string
  to: string
  kind: string
  d: string
  width: number
  hot: boolean
  cold: boolean
  dim: boolean
}

const PAD_LEFT = 22
const PAD_RIGHT = 26
const LANE_COUNT = 3
const LANE_H = 28
const BAND_H = 96

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
/** 刻度之间至少要留这么多像素，留不出就退到更粗的步长再抽稀 */
const MIN_TICK_PX = 48
/** 相邻两个标签之间留的余量：中文数字比英文宽，抽稀时按它算 */
const LABEL_GAP_PX = 58

const ZOOM_MIN = 1
const ZOOM_MAX = 4
const ZOOM_STEP = 1.25

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export interface AxisTick {
  time: number
  x: number
  /** 零点：标日期；其余刻度标时刻 */
  major: boolean
  label: string
  showLabel: boolean
  quiet: boolean
}

function truncate(text: string, limit: number): string {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value))
}

export default function Loom({
  items,
  zoneTotals,
  days,
  links,
  selectedId,
  hoverId,
  linkSrcId,
  focusPair,
  focusZone,
  onHover,
  onStitchClick,
  onThreadClick,
  onFocusZone,
  emptyHint,
}: LoomProps) {
  const weaveRef = useRef<HTMLDivElement>(null)
  const bandsRef = useRef<HTMLDivElement>(null)
  const [geometry, setGeometry] = useState<Geometry>({ offsets: {}, height: 0 })
  /** 可见区宽度和左侧标签列宽度：缩放时按这两项算出轨迹的真实宽度 */
  const [viewport, setViewport] = useState({ containerW: 0, labelW: 214 })
  const [zoom, setZoom] = useState(1)
  /** 缩放时要保持光标下面那个时刻不动，这里记下锚点和光标位置 */
  const anchorRef = useRef<{ ratio: number; pointerX: number } | null>(null)
  /** 拖拽平移：按住的起点和当时的滚动位置 */
  const dragRef = useRef<{ x: number; y: number; left: number; top: number; id: number } | null>(
    null,
  )
  const [panning, setPanning] = useState(false)
  /** 左侧分区列独立滚动，纵向和布面互相跟手 */
  const zonePaneRef = useRef<HTMLDivElement>(null)

  // 只在两边差得多的时候赋值，否则每帧互相触发会变成抖动
  const syncFromCanvas = () => {
    const weave = weaveRef.current
    const pane = zonePaneRef.current
    if (!weave || !pane) return
    if (Math.abs(pane.scrollTop - weave.scrollTop) < 1) return
    pane.scrollTop = weave.scrollTop
  }

  const syncFromPane = () => {
    const weave = weaveRef.current
    const pane = zonePaneRef.current
    if (!weave || !pane) return
    if (Math.abs(weave.scrollTop - pane.scrollTop) < 1) return
    weave.scrollTop = pane.scrollTop
  }

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const active = hoverId ?? selectedId

  const trackW = useMemo(() => Math.max(240, viewport.containerW) * zoom, [viewport.containerW, zoom])

  // 可见区尺寸变化（窗口缩放、侧栏折叠）时重算轨迹宽度
  useEffect(() => {
    const node = weaveRef.current
    if (!node) return
    const measure = () => {
      const head = node.querySelector<HTMLElement>('.band-head')
      setViewport((previous) => {
        const containerW = node.clientWidth
        const labelW = head?.offsetWidth ?? previous.labelW
        if (previous.containerW === containerW && previous.labelW === labelW) return previous
        return { containerW, labelW }
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  /** 分区顺序：有记忆的按固定顺序排出布带，空分区垫两行说明还没长出东西 */
  const zones = useMemo(() => {
    const grouped = new Map<string, LoomMemory[]>()
    for (const item of items) {
      const list = grouped.get(item.module) ?? []
      list.push(item)
      grouped.set(item.module, list)
    }
    const filled = MODULES.filter((module) => (grouped.get(module.key) ?? []).length > 0).map(
      (module) => ({ module, items: grouped.get(module.key) ?? [], empty: false }),
    )
    if (focusZone) return filled
    const empties = MODULES.filter(
      (module) => !grouped.has(module.key) && (zoneTotals[module.key] ?? 0) === 0,
    )
      .slice(0, 2)
      .map((module) => ({ module, items: [] as LoomMemory[], empty: true }))
    return [...filled, ...empties]
  }, [items, focusZone, zoneTotals])

  /** 时间域：第一天零点到最后一天收尾。针脚和刻度都按真实时刻定位 */
  const domain = useMemo(() => {
    if (days.length === 0) return null
    const start = new Date(`${days[0].day}T00:00:00`).getTime()
    const lastDay = new Date(`${days[days.length - 1].day}T00:00:00`).getTime()
    if (!Number.isFinite(start) || !Number.isFinite(lastDay)) return null
    const end = lastDay + DAY_MS
    return { start, end, span: Math.max(DAY_MS, end - start) }
  }, [days])

  /** 针脚坐标：x 由具体时刻决定，y 由道次决定（挤太密就换道，再挤就沿时间轴轻推） */
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; lane: number }>()
    const usable = Math.max(80, trackW - PAD_LEFT - PAD_RIGHT)
    const start = domain?.start ?? 0
    const span = domain?.span ?? 1

    for (const zone of zones) {
      const sorted = [...zone.items].sort(
        (left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt),
      )
      const laneEnd: number[] = []
      for (const item of sorted) {
        const time = new Date(item.createdAt).getTime()
        const ratio = Number.isFinite(time) ? (time - start) / span : 0
        let x = PAD_LEFT + Math.min(1, Math.max(0, ratio)) * usable
        let lane = -1
        for (let index = 0; index < LANE_COUNT; index += 1) {
          if (laneEnd[index] === undefined || x - laneEnd[index] >= 12) {
            lane = index
            break
          }
        }
        if (lane === -1) {
          lane = LANE_COUNT - 1
          x = Math.max(x, (laneEnd[lane] ?? 0) + 10)
        }
        laneEnd[lane] = x
        map.set(item.id, { x, lane })
      }
    }
    return map
  }, [zones, domain, trackW])

  // 布带画完才知道每条带的纵向位置；offsetTop 直接读，比重复算行高稳
  useLayoutEffect(() => {
    const node = bandsRef.current
    if (!node) return
    const offsets: Record<string, number> = {}
    node.querySelectorAll<HTMLElement>('.band').forEach((band) => {
      const zone = band.dataset.zone
      if (zone) offsets[zone] = band.offsetTop
    })
    const height = node.offsetHeight
    setGeometry((previous) => {
      const sameOffsets =
        Object.keys(offsets).length === Object.keys(previous.offsets).length &&
        Object.entries(offsets).every(([key, value]) => previous.offsets[key] === value)
      if (previous.height === height && sameOffsets) return previous
      return { offsets, height }
    })
  }, [items, links, zones, days, trackW])

  // 布面有横向滚动条时可视高度比分区列少一截，用下内边距补齐，滚到底两列才对得齐
  useLayoutEffect(() => {
    const weave = weaveRef.current
    const pane = zonePaneRef.current
    if (!weave || !pane) return
    const gap = Math.max(0, weave.offsetHeight - weave.clientHeight)
    pane.style.paddingBottom = `${gap}px`
  }, [trackW, viewport.containerW, zoom])

  // 缩放后把光标下面那一刻拉回原来的位置，否则画面会往一边滑
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const node = weaveRef.current
    if (!anchor || !node) return
    anchorRef.current = null
    const next = anchor.ratio * (trackW - PAD_LEFT - PAD_RIGHT) - anchor.pointerX + PAD_LEFT
    node.scrollLeft = Math.max(0, next)
  }, [trackW])

  /**
   * 时间刻度。
   * 没放大时一格一天，只标日期；放大到格子够宽，就往下细化到 12/6/3/2/1 小时，
   * 零点标日期、其余标时刻。宽度不够时按整数倍抽稀，宁可少标也不叠字。
   */
  const axis = useMemo(() => {
    const usable = Math.max(80, trackW - PAD_LEFT - PAD_RIGHT)
    const xAt = (time: number) =>
      domain ? PAD_LEFT + ((time - domain.start) / domain.span) * usable : PAD_LEFT
    if (!domain) return { ticks: [] as AxisTick[], xAt, step: DAY_MS }

    // 没放大到一定程度就别拆到小时：总览时一堆 12:00 只会更乱
    const ladder =
      zoom >= 1.6
        ? [HOUR_MS, 2 * HOUR_MS, 3 * HOUR_MS, 6 * HOUR_MS, 12 * HOUR_MS, DAY_MS]
        : [DAY_MS]
    let step = DAY_MS
    for (const candidate of ladder) {
      if ((usable * candidate) / domain.span >= MIN_TICK_PX) {
        step = candidate
        break
      }
    }
    const pxPerStep = (usable * step) / domain.span
    const labelEvery =
      pxPerStep >= LABEL_GAP_PX ? 1 : Math.ceil(LABEL_GAP_PX / Math.max(1, pxPerStep))
    const counts = new Map(days.map((column) => [column.day, column.count]))

    const ticks: AxisTick[] = []
    let index = 0
    for (let time = domain.start; time <= domain.end; time += step, index += 1) {
      const date = new Date(time)
      const midnight = date.getHours() === 0 && date.getMinutes() === 0
      const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
      ticks.push({
        time,
        x: xAt(time),
        major: midnight,
        label: midnight
          ? `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`
          : `${pad2(date.getHours())}:00`,
        showLabel: index === 0 || index % labelEvery === 0,
        quiet: midnight && (counts.get(day) ?? 0) === 0,
      })
    }
    return { ticks, xAt, step }
  }, [domain, days, trackW, zoom])

  const guides = useMemo(
    () =>
      axis.ticks.map((tick) => ({
        key: String(tick.time),
        x: tick.x,
        quiet: tick.quiet,
        minor: !tick.major,
      })),
    [axis],
  )

  const threads = useMemo<ThreadPath[]>(() => {
    if (!geometry.height) return []
    const visible = new Set(items.map((item) => item.id))

    const anchor = (id: string): { x: number; y: number } | null => {
      const item = byId.get(id)
      const position = positions.get(id)
      if (!item || !position) return null
      const bandTop = geometry.offsets[item.module]
      if (bandTop === undefined) return null
      return {
        x: position.x,
        y: bandTop + (BAND_H - LANE_H * LANE_COUNT) / 2 + position.lane * LANE_H + LANE_H / 2,
      }
    }

    const paths: ThreadPath[] = []
    for (const link of links) {
      if (!visible.has(link.from) || !visible.has(link.to)) continue
      const fromZone = byId.get(link.from)?.module
      const toZone = byId.get(link.to)?.module
      if (focusZone && (fromZone !== focusZone || toZone !== focusZone)) continue
      const a = anchor(link.from)
      const b = anchor(link.to)
      if (!a || !b) continue

      const sameBand = fromZone === toZone
      let d: string
      if (sameBand && Math.abs(b.x - a.x) < 2) {
        // 同一列上下两针：往旁边绕一下，不然线会叠成一根竖棍
        const bow = 18 + Math.abs(b.y - a.y) * 0.25
        const mid = (a.y + b.y) / 2
        d = `M${a.x} ${a.y} C${a.x + bow} ${mid} ${b.x + bow} ${mid} ${b.x} ${b.y}`
      } else if (sameBand) {
        const lift = 26 + Math.min(46, Math.abs(b.x - a.x) * 0.14)
        const peak = Math.min(a.y, b.y) - lift
        d = `M${a.x} ${a.y} C${a.x} ${peak} ${b.x} ${peak} ${b.x} ${b.y}`
      } else {
        const bend = Math.min(110, Math.abs(b.y - a.y) * 0.5 + 24)
        const dir = b.y > a.y ? 1 : -1
        d = `M${a.x} ${a.y} C${a.x} ${a.y + bend * dir} ${b.x} ${b.y - bend * dir} ${b.x} ${b.y}`
      }

      const isActive = !!active && (link.from === active || link.to === active)
      paths.push({
        key: linkKey(link.from, link.to),
        from: link.from,
        to: link.to,
        kind: link.kind,
        d,
        width: 1 + link.score * 1.6,
        hot: isActive || focusPair === linkKey(link.from, link.to),
        cold: !!active && !isActive,
        dim: !!linkSrcId && link.from !== linkSrcId && link.to !== linkSrcId,
      })
    }
    return paths
  }, [active, byId, focusPair, focusZone, geometry, items, linkSrcId, links, positions])

  const linkPairs = useMemo(
    () => new Set(links.map((link) => linkKey(link.from, link.to))),
    [links],
  )

  const zoomTo = useCallback((next: number, pointer?: { x: number; ratio: number }) => {
    setZoom((current) => {
      const target = clampZoom(next)
      if (target === current) return current
      if (pointer) anchorRef.current = { ratio: pointer.ratio, pointerX: pointer.x }
      return target
    })
  }, [])

  /**
   * 滚轮缩放。
   * - 裸滚轮 / Ctrl / ⌘ + 滚轮：放大缩小时间轴（触控板捏合手势也走这里）
   * - Shift + 滚轮：横向平移；Alt + 滚轮：纵向平移，交给浏览器自己滚
   */
  const handleWheel = useCallback(
    (event: WheelEvent) => {
      const node = weaveRef.current
      if (!node) return
      if (event.shiftKey || event.altKey) return

      event.preventDefault()
      const rect = node.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const contentX = node.scrollLeft + pointerX
      const usable = Math.max(80, trackW - PAD_LEFT - PAD_RIGHT)
      const ratio = Math.min(1, Math.max(0, (contentX - PAD_LEFT) / usable))
      const factor = Math.exp(-event.deltaY * 0.0015)
      zoomTo(zoom * factor, { x: pointerX, ratio })
    },
    [trackW, zoom, zoomTo],
  )

  useEffect(() => {
    const node = weaveRef.current
    if (!node) return
    // passive: false 才拦得住浏览器默认滚动
    node.addEventListener('wheel', handleWheel, { passive: false })
    return () => node.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  /**
   * 拖拽平移。
   * 只有从空白处（布面、布纹、连线以外的底）按下才拖得动，
   * 针脚、分区标题、连线不抢，点还是点、拖还是拖。
   */
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('.stitch, .band-head, path.hit, button, a, input, select')) return
    const node = weaveRef.current
    if (!node) return
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      left: node.scrollLeft,
      top: node.scrollTop,
      id: event.pointerId,
    }
    node.setPointerCapture(event.pointerId)
    setPanning(true)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const node = weaveRef.current
    if (!drag || !node || drag.id !== event.pointerId) return
    node.scrollLeft = drag.left - (event.clientX - drag.x)
    node.scrollTop = drag.top - (event.clientY - drag.y)
  }

  const endPan = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const node = weaveRef.current
    if (!drag) return
    dragRef.current = null
    setPanning(false)
    if (node?.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId)
  }

  const contentWidth = trackW

  return (
    <>
    <div className="loom-stage">
      <div className="zone-pane" ref={zonePaneRef} onScroll={syncFromPane}>
        <div className="zone-pane-head">
          {focusZone ? `只看 ${MODULE_BY_KEY[focusZone]?.label ?? focusZone}` : '分区 / 日子'}
        </div>
        {zones.length === 0 && (
          <div className="band-head is-static">
            <span className="bh-name">没有落下的针脚</span>
          </div>
        )}
        {zones.map((zone) => {
          const meta = MODULE_BY_KEY[zone.module.key] ?? MODULES[0]
          const total = zoneTotals[zone.module.key] ?? zone.items.length
          const hot = !!active && byId.get(active)?.module === zone.module.key
          return (
            <button
              key={zone.module.key}
              type="button"
              className={`band-head${zone.empty ? ' is-empty' : ''}${hot ? ' is-hot' : ''}`}
              data-sys={meta.system}
              data-zone={zone.module.key}
              aria-label={`只看 ${meta.label}`}
              aria-pressed={focusZone === zone.module.key}
              onClick={() => onFocusZone(focusZone === zone.module.key ? null : zone.module.key)}
            >
              <span className="bh-name">
                {meta.label}
                <span className="bh-count">{total}</span>
              </span>
              <span className="bh-sys">{SYSTEM_LABEL[meta.system]}</span>
              <span className="bh-desc">{zone.empty ? '这一区还没有记忆' : meta.description}</span>
            </button>
          )
        })}
      </div>

      <div
        className={`weave${panning ? ' is-panning' : ''}`}
        ref={weaveRef}
        onScroll={syncFromCanvas}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onPointerLeave={endPan}
      >
        <div className="axis" style={{ width: contentWidth }} aria-hidden="true">
          <div className="axis-days">
          {axis.ticks.map((tick, index) => {
            if (!tick.showLabel) return null
            return (
              <span
                key={tick.time}
                className={`day-tick${index === 0 ? ' is-first' : ''}${
                  tick.quiet ? ' is-quiet' : ''
                }${tick.major ? ' is-major' : ''}`}
                style={{ left: tick.x }}
              >
                {tick.label}
              </span>
            )
          })}
        </div>
      </div>

      <div className="bands" ref={bandsRef} style={{ width: contentWidth }}>
        {zones.length === 0 && (
          <div className="band">
            <div className="band-track">
              <p className="empty-band">{emptyHint ?? '换个筛选条件，或者清空搜索词。'}</p>
            </div>
          </div>
        )}

        {zones.map((zone) => {
          const meta = MODULE_BY_KEY[zone.module.key] ?? MODULES[0]
          const total = zoneTotals[zone.module.key] ?? zone.items.length
          const hot = !!active && byId.get(active)?.module === zone.module.key
          return (
            <div
              key={zone.module.key}
              className={`band${zone.empty ? ' is-empty' : ''}${hot ? ' is-hot' : ''}`}
              data-sys={meta.system}
              data-zone={zone.module.key}
            >
              <div className="band-track">
                {zone.items.map((item) => {
                  const position = positions.get(item.id)
                  if (!position) return null
                  const isSelected = selectedId === item.id
                  const isPeer =
                    !!selectedId &&
                    selectedId !== item.id &&
                    linkPairs.has(linkKey(selectedId, item.id))
                  const faded = !!active && active !== item.id && !isPeer
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={[
                        'stitch',
                        isSelected ? 'is-sel' : '',
                        isPeer ? 'is-peer' : '',
                        linkSrcId === item.id ? 'is-linked-src' : '',
                        faded ? 'is-faded' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      data-weight={item.importance}
                      data-stitch={item.id}
                      style={{
                        left: position.x,
                        top: (BAND_H - LANE_H * LANE_COUNT) / 2 + position.lane * LANE_H,
                      }}
                      aria-label={`${item.moduleLabel}·${LAYER_LABEL[item.layer] ?? item.layer}层：${truncate(
                        item.content,
                        28,
                      )}`}
                      aria-pressed={isSelected}
                      onMouseEnter={() => onHover(item.id)}
                      onMouseLeave={() => onHover(null)}
                      onFocus={() => onHover(item.id)}
                      onBlur={() => onHover(null)}
                      onClick={(event) => {
                        event.stopPropagation()
                        onStitchClick(item.id)
                      }}
                    >
                      <span className="tick" style={{ height: 9 + item.importance * 3 }} />
                      {item.importance >= 5 && <span className="scar" aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}

        <svg
          className="threads"
          height={geometry.height}
          style={{ height: geometry.height }}
          aria-hidden="true"
        >
          <g>
            {guides.map((guide) => (
              <line
                key={`guide-${guide.key}`}
                className={`guide${guide.quiet ? ' is-quiet' : ''}${guide.minor ? ' is-minor' : ''}`}
                x1={guide.x}
                y1={0}
                x2={guide.x}
                y2={geometry.height}
              />
            ))}
          </g>
          <g>
            {threads.map((thread) => (
              <g key={thread.key}>
                <path
                  className={[
                    'link',
                    `k-${thread.kind}`,
                    thread.hot ? 'is-hot' : '',
                    thread.cold ? 'is-cold' : '',
                    thread.dim ? 'is-dim' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  d={thread.d}
                  strokeWidth={thread.width}
                />
                <path
                  className="hit"
                  d={thread.d}
                  data-p1={thread.from}
                  data-p2={thread.to}
                  onMouseEnter={() => onHover(thread.from)}
                  onMouseLeave={() => onHover(null)}
                  onClick={(event) => {
                    event.stopPropagation()
                    onThreadClick(thread.from, thread.to)
                  }}
                />
              </g>
            ))}
          </g>
        </svg>
      </div>
      </div>
    </div>

      <div className="zoom-bar" role="group" aria-label="布面缩放">
        <button
          type="button"
          aria-label="缩小时间轴"
          title="缩小（滚轮也可）"
          disabled={zoom <= ZOOM_MIN + 0.001}
          onClick={() => zoomTo(zoom / ZOOM_STEP)}
        >
          <Minus className="size-3.5" />
        </button>
        <button
          type="button"
          className="zoom-value"
          aria-label={`当前 ${Math.round(zoom * 100)}%，点一下回到原始比例`}
          title="回到原始比例"
          onClick={() => {
            zoomTo(1)
            if (weaveRef.current) weaveRef.current.scrollLeft = 0
          }}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          aria-label="放大时间轴"
          title="放大（滚轮也可）"
          disabled={zoom >= ZOOM_MAX - 0.001}
          onClick={() => zoomTo(zoom * ZOOM_STEP)}
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </>
  )
}
