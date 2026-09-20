import { useState } from 'react'
import { Brain, FileText, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { useMemory } from '../useMemory'
import HermesMemoryPanel from './HermesMemoryPanel'
import { useConfirm } from '@/components/ui/use-confirm'
import type { SettingsPanelProps } from '../useSettings'

const CATEGORY_LABELS: Record<string, string> = {
  preference: '偏好',
  history: '历史',
  summary: '摘要',
  custom: '自定义',
}

/** 记忆面板：长期记忆开关 + 记忆数据管理（本地系统文件 + 数据库双重保险） */
export default function MemoryPanel({ settings, update, notify }: SettingsPanelProps) {
  const { memories, loaded, syncing, create, remove, clearAll } = useMemory()
  const [showAdd, setShowAdd] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const confirmDialog = useConfirm()

  /** 新增一条自定义记忆片段 */
  const handleAdd = async () => {
    if (!content.trim()) {
      notify('记忆内容不能为空', 'error')
      return
    }
    setSubmitting(true)
    try {
      await create({ title: title.trim(), content: content.trim(), category: 'custom', tags: [] })
      setTitle('')
      setContent('')
      setShowAdd(false)
      notify('记忆片段已保存')
    } catch {
      notify('保存失败，请稍后重试', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  /** 删除单条记忆（带二次确认） */
  const handleRemove = async (id: string, label: string) => {
    if (
      !(await confirmDialog.confirm({
        title: '删除记忆',
        description: `确定要删除「${label}」这条记忆吗？`,
        status: 'warning',
        confirmText: '删除',
      }))
    ) {
      return
    }
    try {
      await remove(id)
      notify('记忆已删除')
    } catch {
      notify('删除失败，请稍后重试', 'error')
    }
  }

  /** 清空记忆（带二次确认） */
  const handleClear = async () => {
    if (memories.length === 0) {
      notify('暂无记忆片段')
      return
    }
    if (
      !(await confirmDialog.confirm({
        title: '清空全部记忆',
        description: '确定要清空全部记忆片段吗？该操作不可恢复。',
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      await clearAll()
      notify('全部记忆片段已清空')
    } catch {
      notify('清空失败，请稍后重试', 'error')
    }
  }

  return (
    <SettingsPanel icon={<Brain className="size-5" />} title="记忆" desc="管理对话记忆与上下文，让 AI 更懂你">
      <SettingGroup title="记忆功能">
        <SettingRow icon={<Brain className="size-4" />} label="长期记忆" desc="记住你的偏好与历史对话关键信息">
          <Switch checked={settings.longTermMemory} onCheckedChange={(longTermMemory) => update({ longTermMemory })} />
        </SettingRow>
        <SettingRow icon={<FileText className="size-4" />} label="自动摘要" desc="对话结束时自动生成要点摘要">
          <Switch checked={settings.autoSummarize} onCheckedChange={(autoSummarize) => update({ autoSummarize })} />
        </SettingRow>
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="记忆数据">
          <SettingRow icon={<Brain className="size-4" />} label="已保存记忆" desc="本地系统文件 + 数据库双重保存">
            <span className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-primary)">
              {syncing && <Loader2 className="size-3 animate-spin" />}
              {loaded ? `${memories.length} 条` : '加载中…'}
            </span>
          </SettingRow>
          <SettingRow icon={<Plus className="size-4" />} label="新增记忆片段" desc="手动添加一条自定义记忆">
            <button
              type="button"
              onClick={() => setShowAdd((prev) => !prev)}
              className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              {showAdd ? '取消' : '添加'}
            </button>
          </SettingRow>
          <SettingRow icon={<Trash2 className="size-4" />} label="清空记忆" desc="删除全部记忆片段，AI 将重新认识你">
            <button
              type="button"
              onClick={handleClear}
              className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-xs text-red-500 transition-colors hover:bg-red-500/10"
            >
              清空
            </button>
          </SettingRow>
        </SettingGroup>
      </div>

      {showAdd && (
        <div className="mt-4 rounded-xl border border-(--color-border) bg-(--color-bg-primary) p-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="标题（选填）"
            className="mb-2 w-full rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 py-1.5 text-sm text-(--color-text-primary) outline-none focus:border-(--color-accent)/50"
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="记忆内容"
            rows={3}
            className="mb-3 w-full resize-none rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 py-1.5 text-sm text-(--color-text-primary) outline-none focus:border-(--color-accent)/50"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={submitting}
            className="cursor-pointer rounded-lg bg-(--color-accent) px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </div>
      )}

      {loaded && memories.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          {memories.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-(--color-text-primary)">
                    {item.title || '未命名记忆'}
                  </span>
                  <span className="shrink-0 rounded-full bg-(--color-accent)/10 px-1.5 py-0.5 text-[10px] text-(--color-accent)">
                    {CATEGORY_LABELS[item.category] ?? item.category}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-(--color-text-secondary)">{item.content}</p>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(item.id, item.title || item.content.slice(0, 10))}
                className="shrink-0 cursor-pointer rounded-md p-1 text-(--color-text-secondary) transition-colors hover:bg-red-500/10 hover:text-red-500"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Hermes 智能记忆：自动提炼关键事实 ── */}
      <div className="mt-6 border-t border-(--color-border) pt-5">
        <h3 className="mb-3 text-sm font-semibold text-(--color-text-primary)">智能记忆（自动提炼）</h3>
        <p className="mb-3 text-xs text-(--color-text-secondary)">
          每轮对话完成后自动从对话内容中提炼关键事实，按分类去重存储。仅人工可清理，不会自动过期。
        </p>
        <HermesMemoryPanel />
      </div>
      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
