import { useEffect, useMemo, useState } from 'react'
import { LoaderCircle, Search, Trash2, X } from 'lucide-react'
import {
  clearAgentMemories,
  getCharacterMemories,
  type CharacterMemoryItem,
} from '@/services/api/client-settings'

interface VirtualLifeMemoryDialogProps {
  /** 只显示该角色的记忆；不传则显示当前用户全部角色 */
  agentId?: number
  agentName?: string
  onClose: () => void
}

/**
 * 虚拟生命记忆（character_memories）查看面板。
 *
 * 这套记忆由心跳、漫游和记忆巩固写入，和「长期记忆」面板里的 agent_memories
 * 是两套存储。以前只能从数据库看到它，界面上既看不到也清不掉；这里补上读取入口，
 * 并复用同一个「清空记忆」接口（后端已经会同时清两套）。
 */
export default function VirtualLifeMemoryDialog({
  agentId,
  agentName,
  onClose,
}: VirtualLifeMemoryDialogProps) {
  const [items, setItems] = useState<CharacterMemoryItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [keyword, setKeyword] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [clearing, setClearing] = useState(false)

  const load = () => {
    setLoading(true)
    setError('')
    void getCharacterMemories({ agentId, page: 1, pageSize: 300 })
      .then((res) => {
        if (res?.status !== 200 || !res.data) {
          setError(res?.info || '读取失败')
          return
        }
        setItems(res.data.items ?? [])
        setTotal(Number(res.data.total ?? 0))
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId])

  const filtered = useMemo(() => {
    const query = keyword.trim()
    if (!query) return items
    return items.filter(
      (item) =>
        item.content.includes(query) ||
        item.title.includes(query) ||
        item.layer.includes(query),
    )
  }, [items, keyword])

  const clearAll = async () => {
    if (clearing) return
    if (!confirming) {
      setConfirming(true)
      window.setTimeout(() => setConfirming(false), 4000)
      return
    }
    setClearing(true)
    try {
      const res = await clearAgentMemories(agentId)
      if (res?.status !== 200) {
        setError(res?.info || '清空失败')
        return
      }
      setItems([])
      setTotal(0)
      setConfirming(false)
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-6 backdrop-blur-sm">
      <div className="flex max-h-[76vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-(--color-border) px-5 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-(--color-text-primary)">
              虚拟生命记忆
              <span className="ml-2 text-[11px] font-normal text-(--color-text-secondary)">
                {total} 条{agentName ? ` · ${agentName}` : ''}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-(--color-text-secondary)">
              来自心跳、漫游与记忆巩固，和「长期记忆」是两套存储
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-(--color-text-secondary) transition-colors hover:bg-(--color-bg-tertiary) hover:text-(--color-text-primary)"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-(--color-border) px-5 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-(--color-border) px-2.5 py-1.5">
            <Search className="size-3.5 shrink-0 text-(--color-text-secondary)" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索记忆内容"
              className="w-full bg-transparent text-[12px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-secondary)"
            />
          </div>
          <button
            type="button"
            onClick={() => void clearAll()}
            disabled={clearing || total === 0}
            className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              confirming
                ? 'border-red-500/60 bg-red-500/10 text-red-500'
                : 'border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary)'
            }`}
          >
            <Trash2 className="size-3.5" />
            {confirming ? '再点一次确认清空' : '清空'}
          </button>
        </div>

        <div className="min-h-[120px] flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-(--color-text-secondary)">
              <LoaderCircle className="mr-2 size-4 animate-spin" />
              正在读取…
            </div>
          ) : error ? (
            <p className="py-8 text-center text-[12px] text-red-500">{error}</p>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-(--color-text-secondary)">
              {keyword.trim() ? '没有匹配的记忆' : '这个角色还没有虚拟生命记忆'}
            </p>
          ) : (
            <ul className="space-y-2">
              {filtered.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-(--color-border) px-3 py-2"
                >
                  <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-(--color-text-primary)">
                    {item.content}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-[10.5px] text-(--color-text-secondary)">
                    {item.layer ? <span>{item.layer}</span> : null}
                    {item.importance > 0 ? <span>重要度 {item.importance}</span> : null}
                    {item.createdAt ? <span>{item.createdAt.slice(0, 16)}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && filtered.length !== items.length ? (
          <p className="border-t border-(--color-border) px-5 py-2 text-[11px] text-(--color-text-secondary)">
            已显示 {filtered.length} / {items.length} 条
          </p>
        ) : null}
      </div>
    </div>
  )
}
