import { useEffect, useMemo, useState } from 'react'
import { Check, Search, X } from 'lucide-react'

/**
 * 从上游拉到的模型多选弹窗。
 *
 * 单独做成弹窗而不是表单里内联一个列表：模型多的供应商能拉出几十上百个，
 * 内联展开会把下面「展示名称」「密钥」全推走，用户还得滚回去找。
 */
export default function ModelSelectDialog({
  open,
  models,
  initialSelected = [],
  onCancel,
  onConfirm,
}: {
  open: boolean
  models: string[]
  initialSelected?: string[]
  onCancel: () => void
  onConfirm: (selected: string[]) => void
}) {
  const [selected, setSelected] = useState<string[]>(initialSelected)
  const [filter, setFilter] = useState('')

  // 每次打开都从当前表单里已有的模型重新勾选，不沿用上一次的临时状态
  useEffect(() => {
    if (open) {
      setSelected(initialSelected)
      setFilter('')
    }
    // initialSelected 是数组字面量，按内容比较才不会被每次渲染重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSelected.join('|')])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onCancel])

  const filtered = useMemo(
    () =>
      models.filter((id) =>
        id.toLowerCase().includes(filter.trim().toLowerCase()),
      ),
    [models, filter],
  )

  if (!open) return null

  const allSelected =
    filtered.length > 0 && filtered.every((id) => selected.includes(id))

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleAll = () => {
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !filtered.includes(id)))
      return
    }
    setSelected((prev) => {
      const next = [...prev]
      for (const id of filtered) if (!next.includes(id)) next.push(id)
      return next
    })
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="选择模型"
        onClick={(event) => event.stopPropagation()}
        className="animate-page-enter flex max-h-[min(620px,86vh)] w-full max-w-[420px] flex-col overflow-hidden rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) shadow-[0_28px_80px_-24px_rgba(0,0,0,0.55)]"
      >
        <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-4">
          <h3 className="text-[15px] font-semibold text-(--color-text-primary)">选择模型</h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <p className="shrink-0 px-5 pb-3 text-[12px] leading-relaxed text-(--color-text-secondary)">
          以下是模型提供商返回的可用模型，勾选的模型会加入模型目录。
        </p>

        <div className="flex shrink-0 items-center gap-2 px-5 pb-2.5">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-(--color-text-muted)"
              aria-hidden="true"
            />
            <input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="搜索模型"
              aria-label="搜索模型"
              className="h-8 w-full rounded-lg border border-(--color-border) bg-(--color-bg-primary) pl-8 pr-3 text-[12px] text-(--color-text-primary) outline-none placeholder:text-(--color-text-muted) focus:border-(--color-accent)/60"
            />
          </div>
          <button
            type="button"
            onClick={toggleAll}
            className="shrink-0 cursor-pointer rounded-md px-1.5 py-1 text-[11.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover) hover:text-(--color-text-primary)"
          >
            {allSelected ? '取消全选' : '全选'}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-[12px] text-(--color-text-muted)">
              没有匹配的模型
            </p>
          ) : (
            <ul className="flex flex-col">
              {filtered.map((id) => {
                const checked = selected.includes(id)
                return (
                  <li key={id}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-(--color-sidebar-hover)">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(id)}
                        className="size-3.5 shrink-0 cursor-pointer accent-(--color-accent)"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-(--color-text-primary)">
                        {id}
                      </span>
                      {checked && (
                        <Check className="size-3.5 shrink-0 text-(--color-accent)" aria-hidden="true" />
                      )}
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-(--color-border) bg-(--color-surface-muted)/40 px-4 py-3">
          <span className="text-[11px] text-(--color-text-muted)">已选 {selected.length} 个</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-8 cursor-pointer rounded-lg px-3 text-xs text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onConfirm(selected)}
              disabled={selected.length === 0}
              className="h-8 cursor-pointer rounded-lg bg-(--color-accent-strong) px-3.5 text-xs font-medium text-(--color-accent-fg) transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              更新列表
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
