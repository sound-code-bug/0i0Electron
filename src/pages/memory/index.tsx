import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link2, Loader2, MoreHorizontal, RefreshCw, Search, Sparkles } from 'lucide-react'

import {
  deleteAgentMemory,
  getAgentMemories,
  type AgentMemoryItem,
} from '@/services/api/client-settings'
import { getAgentDetail, getAgents, type Agent } from '@/services/api/client-characters'
import { message } from '@/components/ui/message'
import { RequireLogin } from '@/components/AuthGuard'
import { LoginRequiredState } from '@/components/ui/empty-state'
import { useConfirm } from '@/components/ui/use-confirm'
import type { LocalMemoryNote } from '@/types/memory-notes'
import { attachUrl } from '@/utils/attach'

import Loom, { type DayColumn } from './components/Loom'
import Spool, { type SpoolRelation } from './components/Spool'
import VirtualLifeMemoryDialog from './components/VirtualLifeMemoryDialog'
import {
  LAYER_LABEL,
  fromLocalNote,
  toLoomMemory,
  type LoomMemory,
} from './loom-model'
import {
  EMPTY_EDITS,
  addManualLink,
  applyEdits,
  cutLink,
  degreeOf,
  deriveLoomLinks,
  linkKey,
  loadEdits,
  saveEdits,
  setLinkTension,
  type RelationEdits,
} from './loom-links'
import './loom.css'

/**
 * 记忆页：一块织出来的布。
 *
 * 分区是横向布带（海马体、杏仁核……），日子是竖着的经线，
 * 每条记忆是一枚针脚，记忆之间的关系是跨带走线。
 * 线可以在页面上牵、剪、调松紧，改动用本机存储记住。
 */

const MEMORY_PAGE_SIZE = 500
const MEMORY_MAX_TOTAL = 6000
const LAYERS = ['all', 'L1', 'L2', 'L3', 'L4'] as const
const IMPORTANCE_OPTIONS = [
  { value: 0, label: '全部' },
  { value: 2, label: '≥ 2 会留下' },
  { value: 3, label: '≥ 3 记得住' },
  { value: 4, label: '≥ 4 扎下根' },
  { value: 5, label: '= 5 刻痕' },
]

type LayerFilter = (typeof LAYERS)[number]

/** 严格模式下 effect 会跑两次，后端对并发有保护，这里共用同一个请求 */
let memoriesRequest: Promise<AgentMemoryItem[]> | null = null

async function fetchAllMemories(): Promise<AgentMemoryItem[]> {
  const first = await getAgentMemories({ page: 1, pageSize: MEMORY_PAGE_SIZE })
  if (first?.status !== 200) {
    throw new Error(`记忆接口：${first?.status ?? '?'} ${first?.info ?? ''}`.trim())
  }
  const items = [...(first.data?.items ?? [])]
  const total = Math.min(
    Math.max(Number(first.data?.total ?? items.length), items.length),
    MEMORY_MAX_TOTAL,
  )
  const pages = Math.ceil(total / MEMORY_PAGE_SIZE)
  for (let page = 2; page <= pages; page += 1) {
    const next = await getAgentMemories({ page, pageSize: MEMORY_PAGE_SIZE })
    if (next?.status !== 200) break
    const batch = next.data?.items ?? []
    if (batch.length === 0) break
    items.push(...batch)
    if (items.length >= MEMORY_MAX_TOTAL) break
  }
  return items.slice(0, MEMORY_MAX_TOTAL)
}

function loadMemoriesOnce(): Promise<AgentMemoryItem[]> {
  if (!memoriesRequest) {
    memoriesRequest = fetchAllMemories().catch((error) => {
      memoriesRequest = null
      throw error
    })
  }
  return memoriesRequest
}

function buildDays(items: LoomMemory[]): DayColumn[] {
  const counts = new Map<string, number>()
  for (const item of items) {
    if (!item.day) continue
    counts.set(item.day, (counts.get(item.day) ?? 0) + 1)
  }
  const sorted = [...counts.keys()].sort()
  if (sorted.length === 0) return []

  // 空着的日子也要占一个位置：沉默的那几天，布面上就该是空的
  const toNumber = (day: string) => {
    const [year, month, date] = day.split('-').map(Number)
    return Date.UTC(year, month - 1, date) / 86_400_000
  }
  const start = toNumber(sorted[0])
  const end = toNumber(sorted[sorted.length - 1])
  const days: DayColumn[] = []
  for (let cursor = start; cursor <= end; cursor += 1) {
    const iso = new Date(cursor * 86_400_000).toISOString().slice(0, 10)
    days.push({ day: iso, count: counts.get(iso) ?? 0 })
  }
  return days
}

function MemoryLoomPageContent() {
  const [cloudMemories, setCloudMemories] = useState<AgentMemoryItem[]>([])
  const [localNotes, setLocalNotes] = useState<LocalMemoryNote[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [agentId, setAgentId] = useState(0)

  const [layer, setLayer] = useState<LayerFilter>('all')
  const [minImportance, setMinImportance] = useState(0)
  const [query, setQuery] = useState('')
  const [isolate, setIsolate] = useState(false)
  const [focusZone, setFocusZone] = useState<string | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [linkSrcId, setLinkSrcId] = useState<string | null>(null)
  const [focusPair, setFocusPair] = useState<string | null>(null)

  const [edits, setEdits] = useState<RelationEdits>(EMPTY_EDITS)
  const [legendOpen, setLegendOpen] = useState(false)
  const [importanceOpen, setImportanceOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [virtualOpen, setVirtualOpen] = useState(false)
  const [refreshingLocal, setRefreshingLocal] = useState(false)
  const localRequestRef = useRef<Promise<void> | null>(null)

  const confirmDialog = useConfirm()

  const load = useCallback(async () => {
    try {
      const [memoryRes, agentRes] = await Promise.allSettled([
        loadMemoriesOnce(),
        getAgents({ page: 1, pageSize: 100 }),
      ])
      if (memoryRes.status === 'fulfilled') {
        setCloudMemories(memoryRes.value)
        setError('')
      } else {
        setError(
          `记忆加载失败：${(memoryRes.reason as Error)?.message ?? '网络错误'}`,
        )
      }
      if (agentRes.status === 'fulfilled') {
        setAgents((agentRes.value?.data?.data ?? []) as Agent[])
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  /*
   * 左栏角色头像单独补齐。
   *
   * /client/agents 按 id 倒序分页、每页最多 100 条，翻不到早建的角色
   * （大肥鱼、0i0助手这些），于是头像一律退化成一个首字。
   * 这里按记忆里实际出现的角色 id 逐条取详情，只补缺的那几个。
   */
  useEffect(() => {
    const known = new Set(agents.map((agent) => agent.id))
    const missing = Array.from(new Set(cloudMemories.map((item) => item.agentId))).filter(
      (id) => id > 0 && !known.has(id),
    )
    if (missing.length === 0) return

    let cancelled = false
    void Promise.all(
      missing.map(async (id) => {
        try {
          const res = await getAgentDetail(id)
          const detail = res.data
          if (!detail) return null
          return {
            id,
            name: detail.name,
            avatar: detail.avatar,
            cover: detail.cover,
          } as Agent
        } catch {
          return null
        }
      }),
    ).then((rows) => {
      if (cancelled) return
      const found = rows.filter((row): row is Agent => row !== null)
      if (found.length === 0) return
      setAgents((prev) => {
        const byId = new Map(prev.map((agent) => [agent.id, agent]))
        for (const agent of found) {
          byId.set(agent.id, { ...byId.get(agent.id), ...agent } as Agent)
        }
        return Array.from(byId.values())
      })
    })

    return () => {
      cancelled = true
    }
  }, [agents, cloudMemories])

  const reloadLocal = useCallback(async () => {
    const api = typeof window !== 'undefined' ? window.memoryNotes : undefined
    if (!api) return
    if (localRequestRef.current) return localRequestRef.current
    const request = (async () => {
      setRefreshingLocal(true)
      try {
        const result = await api.list()
        if (result.ok) setLocalNotes(result.data)
      } catch {
        // 本地记忆读不到时，云端那一片照常显示
      } finally {
        setRefreshingLocal(false)
        localRequestRef.current = null
      }
    })()
    localRequestRef.current = request
    return request
  }, [])

  useEffect(() => {
    void reloadLocal()
  }, [reloadLocal])

  /** 全部针脚（当前角色），云端 + 本机 Obsidian 笔记合成一处 */
  const allItems = useMemo(() => {
    const cloud = cloudMemories.map(toLoomMemory)
    const local = localNotes.map(fromLocalNote)
    const merged = [...cloud, ...local]
    return agentId > 0 ? merged.filter((item) => item.agentId === agentId) : merged
  }, [cloudMemories, localNotes, agentId])

  const agentEntries = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; count: number }>()
    for (const agent of agents) {
      byId.set(agent.id, { id: agent.id, name: agent.name || '', count: 0 })
    }
    for (const item of [...cloudMemories.map(toLoomMemory), ...localNotes.map(fromLocalNote)]) {
      const current = byId.get(item.agentId)
      if (current) {
        current.count += 1
        // 角色列表/详情没给 name 时用记忆自带的角色名补齐，避免整页崩溃
        if (!current.name) current.name = item.agentName || '角色'
      } else byId.set(item.agentId, { id: item.agentId, name: item.agentName || '角色', count: 1 })
    }
    return [...byId.values()]
      .filter((entry) => entry.count > 0)
      .sort((left, right) => right.count - left.count)
  }, [agents, cloudMemories, localNotes])

  useEffect(() => {
    if (agentEntries.length === 0) return
    if (agentEntries.some((entry) => entry.id === agentId)) return
    setAgentId(agentEntries[0].id)
  }, [agentEntries, agentId])

  const storageKey = `0i0:loom:${agentId || 'all'}:v1`

  // 换角色就换一份线轴记录：不同角色的记忆不该共用一套手工线
  useEffect(() => {
    setEdits(loadEdits(storageKey))
    setSelectedId(null)
    setLinkSrcId(null)
    setFocusPair(null)
    setFocusZone(null)
  }, [storageKey])

  const derivedLinks = useMemo(() => deriveLoomLinks(allItems), [allItems])
  const links = useMemo(() => applyEdits(derivedLinks, edits), [derivedLinks, edits])
  const degree = useMemo(() => degreeOf(links), [links])
  const days = useMemo(() => buildDays(allItems), [allItems])

  const zoneTotals = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const item of allItems) {
      totals[item.module] = (totals[item.module] ?? 0) + 1
    }
    return totals
  }, [allItems])

  const items = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return allItems.filter((item) => {
      if (layer !== 'all' && item.layer !== layer) return false
      if (item.importance < minImportance) return false
      if (focusZone && item.module !== focusZone) return false
      if (keyword) {
        const haystack = `${item.content} ${item.moduleLabel} ${item.category}`.toLowerCase()
        if (!haystack.includes(keyword)) return false
      }
      if (isolate && !(degree.get(item.id) ?? 0)) return false
      return true
    })
  }, [allItems, layer, minImportance, focusZone, query, isolate, degree])

  const visibleIds = useMemo(() => new Set(items.map((item) => item.id)), [items])
  const visibleLinks = useMemo(
    () => links.filter((link) => visibleIds.has(link.from) && visibleIds.has(link.to)),
    [links, visibleIds],
  )
  const byId = useMemo(() => new Map(allItems.map((item) => [item.id, item])), [allItems])
  const selected = selectedId ? byId.get(selectedId) ?? null : null

  const relationships: SpoolRelation[] = useMemo(() => {
    if (!selected) return []
    return links
      .filter((link) => link.from === selected.id || link.to === selected.id)
      .map((link) => ({
        link,
        other: byId.get(link.from === selected.id ? link.to : link.from),
      }))
      .filter((entry): entry is SpoolRelation => !!entry.other)
      .sort((left, right) => right.link.score - left.link.score)
  }, [selected, links, byId])

  const stats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of items) counts.set(item.day, (counts.get(item.day) ?? 0) + 1)
    const densest = [...counts.entries()].sort((left, right) => right[1] - left[1])[0]
    return {
      stitches: items.length,
      threads: visibleLinks.length,
      span: days.length,
      densest: densest ? densest[0].slice(5).replace('-', '/') : '—',
    }
  }, [items, visibleLinks, days.length])

  const updateEdits = useCallback(
    (next: RelationEdits) => {
      setEdits(next)
      saveEdits(storageKey, next)
    },
    [storageKey],
  )

  const handleStitchClick = useCallback(
    (id: string) => {
      if (linkSrcId && linkSrcId !== id) {
        updateEdits(addManualLink(edits, linkSrcId, id))
        setLinkSrcId(null)
        setSelectedId(id)
        setFocusPair(null)
        return
      }
      setSelectedId((current) => (current === id ? null : id))
      setFocusPair(null)
    },
    [edits, linkSrcId, updateEdits],
  )

  const handleThreadClick = useCallback((from: string, to: string) => {
    setSelectedId(from)
    setFocusPair(linkKey(from, to))
    setLinkSrcId(null)
  }, [])

  const handleDelete = useCallback(async () => {
    if (!selected) return
    const ok = await confirmDialog.confirm({
      title: '删掉这枚针脚',
      description: '这段记忆会从角色记忆里移除，连在它上面的线也会一起断掉。',
      status: 'error',
      confirmText: '删掉',
    })
    if (!ok) return

    if (selected.source === 'local') {
      const result = await window.memoryNotes?.remove(selected.id.replace(/^local:/, ''))
      if (result && !result.ok) {
        message.error(result.error || '本地笔记删除失败')
        return
      }
      setLocalNotes((current) =>
        current.filter((note) => `local:${note.id}` !== selected.id),
      )
    } else {
      const result = await deleteAgentMemory(selected.id)
      if (result?.status !== 200) {
        message.error(result?.info || '删除失败')
        return
      }
      setCloudMemories((current) => current.filter((item) => String(item.id) !== selected.id))
    }

    setSelectedId(null)
    setFocusPair(null)
    message.success('这段记忆拔掉了')
  }, [confirmDialog, selected])

  const handleCopy = useCallback(() => {
    if (!selected) return
    void navigator.clipboard?.writeText(selected.content)
    message.success('原文已复制')
  }, [selected])

  // Esc：先收线，再收起线轴
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (linkSrcId) {
        setLinkSrcId(null)
        return
      }
      if (selectedId) {
        setSelectedId(null)
        setFocusPair(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [linkSrcId, selectedId])

  const activeAgentName =
    agentEntries.find((entry) => entry.id === agentId)?.name ??
    cloudMemories[0]?.agentName ??
    '角色'

  const agentAvatar = (avatar?: string) =>
    avatar && /^(https?:|data:|\/)/i.test(avatar) ? attachUrl(avatar) : ''

  return (
    <div className="loom-shell">
      <nav className="agent-rail" aria-label="角色列表">
        {agentEntries.map((entry) => {
          const active = entry.id === agentId
          const avatar = agentAvatar(
            agents.find((agent) => agent.id === entry.id)?.avatar,
          )
          return (
            <button
              key={entry.id}
              type="button"
              className={`agent-item${active ? ' is-active' : ''}`}
              aria-pressed={active}
              title={`${entry.name} · ${entry.count} 条记忆`}
              onClick={() => setAgentId(entry.id)}
            >
              {avatar ? (
                <img className="agent-avatar" src={avatar} alt="" />
              ) : (
                <span className="agent-avatar agent-initial" aria-hidden="true">
                  {(entry.name || '角').slice(0, 1)}
                </span>
              )}
              <span className="agent-name">{entry.name}</span>
              <span className="agent-count">{entry.count}</span>
            </button>
          )
        })}
      </nav>

      <div className="loom">
        <header className="loom-bar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M4 6h16M4 12h16M4 18h16" opacity=".55" />
                <path d="M7 3.5v17M12 3.5v17M17 3.5v17" opacity=".3" />
                <path d="M4 8.5c3.4 2.6 12.6 2.6 16-1.4" />
                <path d="M4 16.5c4.6-3.4 11.6-2.2 16 1.2" />
              </svg>
            </span>
            <span className="brand-text">
              <strong className="brand-name">织忆</strong>
            </span>
          </div>

          <div className="stats" role="list">
            <div className="stat" role="listitem">
              <span className="stat-num">{stats.stitches}</span>
              <span className="stat-key">针脚</span>
            </div>
            <div className="stat" role="listitem">
              <span className="stat-num">{stats.threads}</span>
              <span className="stat-key">连线</span>
            </div>
            <div className="stat" role="listitem">
              <span className="stat-num">{stats.span}</span>
              <span className="stat-key">天跨度</span>
            </div>
            <div className="stat" role="listitem">
              <span className="stat-num">{stats.densest}</span>
              <span className="stat-key">最密</span>
            </div>
          </div>

          <div className="tools">
            <label className="field">
              <Search className="size-3.5" />
              <input
                type="search"
                value={query}
                placeholder="搜记忆内容"
                aria-label="搜索记忆内容"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>

            <div className="seg" role="group" aria-label="按存储层筛选">
              {LAYERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  data-tier={value}
                  className={layer === value ? 'on' : ''}
                  aria-pressed={layer === value}
                  onClick={() => setLayer(value)}
                >
                  {value === 'all' ? '全部层' : LAYER_LABEL[value] ?? value}
                </button>
              ))}
            </div>

            <div className="imp">
              <span className="imp-label">重要度</span>
              <button
                type="button"
                className="imp-btn"
                aria-expanded={importanceOpen}
                onClick={() => setImportanceOpen((open) => !open)}
              >
                <span>{minImportance ? `≥ ${minImportance}` : '全部'}</span>
                <svg
                  viewBox="0 0 24 24"
                  width="12"
                  height="12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {importanceOpen && (
                <div className="imp-menu">
                  {IMPORTANCE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      data-threshold={option.value}
                      onClick={() => {
                        setMinImportance(option.value)
                        setImportanceOpen(false)
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="ghost"
              aria-pressed={isolate}
              title="只留下有线的针脚"
              onClick={() => setIsolate((value) => !value)}
            >
              <Link2 className="size-3.5" />
              <span className="ghost-label">只看有线</span>
            </button>

            <button
              type="button"
              className="ghost"
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((open) => !open)}
            >
              线图
            </button>

            <button
              type="button"
              className="ghost"
              title="虚拟生命记忆"
              onClick={() => setVirtualOpen(true)}
            >
              <Sparkles className="size-3.5" />
              <span className="ghost-label">虚拟生命</span>
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="ghost"
                aria-expanded={moreOpen}
                title="更多"
                onClick={() => setMoreOpen((open) => !open)}
              >
                <MoreHorizontal className="size-4" />
              </button>
              {moreOpen && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                    onClick={() => setMoreOpen(false)}
                  />
                  <div className="imp-menu" style={{ width: 176 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false)
                        void reloadLocal()
                      }}
                    >
                      {refreshingLocal ? '正在重读本地记忆…' : '重新读取本地记忆'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false)
                        void window.memoryNotes?.openVault()
                      }}
                    >
                      打开记忆库
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setMoreOpen(false)
                        const ok = await confirmDialog.confirm({
                          title: '清空本地记忆',
                          description: '会删掉本地记忆库里的全部笔记，不可恢复。',
                          status: 'error',
                          confirmText: '清空',
                        })
                        if (!ok) return
                        const result = await window.memoryNotes?.clear()
                        if (!result || !result.ok) {
                          message.error(result?.error || '清空失败')
                          return
                        }
                        setLocalNotes([])
                        message.success(`已清空 ${result.data.removed} 篇本地记忆`)
                      }}
                    >
                      清空本地记忆
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false)
                        memoriesRequest = null
                        setLoading(true)
                        void load()
                      }}
                    >
                      <RefreshCw className="size-3" /> 重新拉取角色记忆
                    </button>
                  </div>
                </>
              )}
            </div>

            {legendOpen && (
              <div className="legend">
                <p className="legend-h">线的含义</p>
                <ul>
                  <li>
                    <i className="ln ln-word" aria-hidden="true" />
                    共用一个词
                  </li>
                  <li>
                    <i className="ln ln-scene" aria-hidden="true" />
                    发生在同一段对话
                  </li>
                  <li>
                    <i className="ln ln-time" aria-hidden="true" />
                    前后脚发生
                  </li>
                  <li>
                    <i className="ln ln-emotion" aria-hidden="true" />
                    同一种情绪
                  </li>
                  <li>
                    <i className="ln ln-manual" aria-hidden="true" />
                    你亲手牵的
                  </li>
                </ul>
                <p className="legend-h">针脚高度</p>
                <p className="legend-note">
                  越高越重：<b>1</b> 一闪而过 → <b>5</b> 刻痕。颜色是它归属的系统。
                </p>
              </div>
            )}
          </div>
        </header>

        {error && <p className="loom-error">{error}</p>}

        <main className="stage">
          {loading ? (
            <div className="loom-placeholder">
              <div>
                <Loader2 className="mx-auto mb-3 size-5 animate-spin" />
                正在把记忆摊上织机…
              </div>
            </div>
          ) : allItems.length === 0 ? (
            <div className="loom-placeholder">
              <div>
                <strong>这块布还是空的</strong>
                先和{activeAgentName}聊几句，记忆会一针一针落下来。
              </div>
            </div>
          ) : (
            <Loom
              items={items}
              zoneTotals={zoneTotals}
              days={days}
              links={links}
              selectedId={selectedId}
              hoverId={hoverId}
              linkSrcId={linkSrcId}
              focusPair={focusPair}
              focusZone={focusZone}
              onHover={setHoverId}
              onStitchClick={handleStitchClick}
              onThreadClick={handleThreadClick}
              onFocusZone={setFocusZone}
              emptyHint={
                isolate ? '现在没有带线的针脚，先关掉「只看有线」。' : undefined
              }
            />
          )}

          {selected && (
            <Spool
              item={selected}
              relations={relationships}
              focusPair={focusPair}
              isLinkSource={linkSrcId === selected.id}
              onSelect={setSelectedId}
              onStartLink={() =>
                setLinkSrcId((current) => (current === selected.id ? null : selected.id))
              }
              onCut={(key) => {
                updateEdits(cutLink(edits, key))
                if (focusPair === key) setFocusPair(null)
              }}
              onTension={(key, value) => updateEdits(setLinkTension(edits, key, value))}
              onCopy={handleCopy}
              onDelete={() => void handleDelete()}
              onClose={() => {
                setSelectedId(null)
                setFocusPair(null)
              }}
            />
          )}

          {linkSrcId && (
            <div className="linker-hint">
              <span>正牵着一根线：点另一枚针脚把它接上</span>
              <button type="button" onClick={() => setLinkSrcId(null)}>
                收线
              </button>
            </div>
          )}
        </main>

        <footer className="loom-foot">
          <span>
            {linkSrcId
              ? '点另一枚针脚接上这根线；Esc 收起。'
              : '滚轮缩放时间轴 · 点针脚看它连着谁 · 「牵一条线」把两段记忆接起来'}
          </span>
          <span className="foot-keys">
            <kbd>滚轮</kbd> 缩放　<kbd>Esc</kbd> 收线
          </span>
        </footer>
      </div>

      {virtualOpen && (
        <VirtualLifeMemoryDialog
          agentId={agentId || undefined}
          agentName={activeAgentName}
          onClose={() => setVirtualOpen(false)}
        />
      )}

      {confirmDialog.dialog}
    </div>
  )
}

/**
 * 页面层登录守卫：未登录保留织忆框架（左侧角色栏空栏 + 顶栏
 * 「织忆」品牌，无针脚/连线等 0 统计与搜索工具），内容区统一
 * 未登录卡片；织忆组件不挂载，不请求记忆/角色数据。登录后原样渲染。
 */
export default function MemoryLoomPage() {
  return (
    <RequireLogin
      fallback={
    <div className="loom-shell">
      <div className="loom">
        <header className="loom-bar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M4 6h16M4 12h16M4 18h16" opacity=".55" />
                <path d="M7 3.5v17M12 3.5v17M17 3.5v17" opacity=".3" />
                <path d="M4 8.5c3.4 2.6 12.6 2.6 16-1.4" />
                <path d="M4 16.5c4.6-3.4 11.6-2.2 16 1.2" />
              </svg>
            </span>
            <span className="brand-text">
              <strong className="brand-name">织忆</strong>
            </span>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center">
            <LoginRequiredState />
          </div>
        </main>
      </div>
    </div>
      }
    >
      <MemoryLoomPageContent />
    </RequireLogin>
  )
}
