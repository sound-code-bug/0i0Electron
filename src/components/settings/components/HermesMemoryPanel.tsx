/**
 * Hermes 记忆管理面板。
 *
 * 功能：
 * - 查看所有已提炼的事实（按分类筛选）
 * - 搜索事实
 * - 手动删除单条 / 清空全部
 * - 手动触发去重合并
 * - 显示存储统计
 */

import { useCallback, useEffect, useState } from 'react'
import { Search, Trash2, RefreshCw, Filter, Brain, X } from 'lucide-react'
import { hermesMemory } from '@/services/hermes-memory'
import type { HermesFact, FactCategory } from '@/services/hermes-memory'
import { FACT_CATEGORY_META } from '@/services/hermes-memory'
import { ScrollArea } from '@/layout'
import { useConfirm } from '@/components/ui/use-confirm'

type CategoryFilter = FactCategory | 'all'

export default function HermesMemoryPanel() {
  const [facts, setFacts] = useState<HermesFact[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<CategoryFilter>('all')
  const [dedupResult, setDedupResult] = useState<{ merged: number; removed: number } | null>(null)
  const [stats, setStats] = useState<{ totalFacts: number; byCategory: Record<string, number> }>({ totalFacts: 0, byCategory: {} })
  const confirmDialog = useConfirm()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [all, st] = await Promise.all([hermesMemory.load(), hermesMemory.stats()])
      setFacts(all)
      setStats(st)
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  // 筛选 + 搜索
  const filtered = facts.filter((f) => {
    if (filter !== 'all' && f.category !== filter) return false
    if (search && !f.content.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  // 按分类分组
  const grouped = new Map<string, HermesFact[]>()
  for (const f of filtered) {
    const label = FACT_CATEGORY_META[f.category]?.label ?? f.category
    const group = grouped.get(label) ?? []
    group.push(f)
    grouped.set(label, group)
  }

  const handleDelete = async (id: string) => {
    await hermesMemory.remove(id)
    await load()
  }

  const handleClearAll = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '清空全部记忆',
        description: '确定要清空所有 Hermes 记忆吗？此操作不可恢复。',
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    await hermesMemory.clearAll()
    await load()
  }

  const handleDeduplicate = async () => {
    const result = await hermesMemory.deduplicate()
    setDedupResult(result)
    await load()
    setTimeout(() => setDedupResult(null), 3000)
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 统计信息 */}
      <div className="flex items-center gap-3 rounded-lg border border-(--color-border) bg-(--color-bg-primary) px-4 py-3">
        <Brain className="size-5 text-(--color-accent)" />
        <div className="flex-1">
          <span className="text-sm font-semibold text-(--color-text-primary)">
            {stats.totalFacts} 条记忆
          </span>
          <span className="ml-3 text-xs text-(--color-text-secondary)">
            {Object.entries(stats.byCategory)
              .map(([k, v]) => `${FACT_CATEGORY_META[k as FactCategory]?.label ?? k}:${v}`)
              .join(' · ')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleDeduplicate}
            title="去重合并"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <RefreshCw className="size-3.5" />
          </button>
          <button
            onClick={handleClearAll}
            title="清空全部"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-red-500/10 hover:text-red-500"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 去重结果提示 */}
      {dedupResult && (
        <div className="rounded-lg border border-green-500/20 bg-green-500/5 px-3 py-2 text-xs text-green-600">
          去重完成：合并 {dedupResult.merged} 组，移除 {dedupResult.removed} 条重复记忆
        </div>
      )}

      {/* 搜索 + 筛选 */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-secondary)" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索记忆…"
            className="w-full rounded-lg border border-(--color-border) bg-(--color-bg-primary) py-1.5 pl-8 pr-3 text-xs text-(--color-text-primary) placeholder:text-(--color-text-secondary) outline-none focus:border-(--color-accent)/50"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 size-4 -translate-y-1/2 cursor-pointer text-(--color-text-secondary) hover:text-(--color-text-primary)"
            >
              <X className="size-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-(--color-border) p-0.5">
          <Filter className="ml-1 size-3 text-(--color-text-secondary)" />
          {(['all', 'identity', 'preference', 'decision', 'relationship', 'event', 'knowledge'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setFilter(cat)}
              className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] transition-colors ${
                filter === cat
                  ? 'bg-(--color-accent)/10 text-(--color-accent) font-medium'
                  : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
              }`}
            >
              {cat === 'all' ? '全部' : FACT_CATEGORY_META[cat]?.label ?? cat}
            </button>
          ))}
        </div>
      </div>

      {/* 记忆列表（按分类分组） */}
      {loading ? (
        <p className="py-8 text-center text-xs text-(--color-text-secondary)">加载中…</p>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-xs text-(--color-text-secondary)">
          {search ? '没有匹配的记忆' : '暂无记忆，对话中将自动提炼关键事实'}
        </p>
      ) : (
        <ScrollArea className="h-72">
          <div className="space-y-3 pr-1">
            {Array.from(grouped.entries()).map(([label, items]) => (
              <div key={label}>
                <h4 className="mb-1.5 text-[11px] font-medium text-(--color-text-secondary)">{label}</h4>
                <ul className="space-y-1">
                  {items.map((fact) => (
                    <li
                      key={fact.id}
                      className="group/mem flex items-start gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors hover:bg-(--color-sidebar-hover)"
                    >
                      <span
                        className="mt-0.5 size-1.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            fact.confidence >= 0.9 ? '#22c55e' :
                            fact.confidence >= 0.7 ? '#f59e0b' :
                            '#94a3b8',
                        }}
                      />
                      <span className="flex-1 leading-relaxed text-(--color-text-primary)">
                        {fact.content}
                      </span>
                      <button
                        onClick={() => handleDelete(fact.id)}
                        title="删除此记忆"
                        className="shrink-0 cursor-pointer rounded p-0.5 text-(--color-text-secondary) opacity-0 transition-opacity hover:text-red-500 group-hover/mem:opacity-100"
                      >
                        <X className="size-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
      {confirmDialog.dialog}
    </div>
  )
}
