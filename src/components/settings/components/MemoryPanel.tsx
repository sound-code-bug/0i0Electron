import { useState } from 'react'
import { Brain, FileText, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { useMemory } from '../useMemory'
import { useLongTermMemory } from '../useLongTermMemory'
import { useConfirm } from '@/components/ui/use-confirm'
import type { AgentMemoryItem } from '@/services/api/client-settings'
import type { SettingsPanelProps } from '../useSettings'

const CATEGORY_LABELS: Record<string, string> = {
  preference: '偏好',
  history: '历史',
  summary: '摘要',
  custom: '自定义',
  fact: '事实',
  relationship: '关系成长',
  state: '状态',
  knowledge: '知识',
}

/** 记忆面板：长期记忆开关 + 记忆数据管理（本地系统文件 + 数据库双重保险） */
export default function MemoryPanel({ settings, update, notify }: SettingsPanelProps) {
  const { memories, loaded, syncing, create, remove, clearAll } = useMemory()
  const longTerm = useLongTermMemory()
  const [showAdd, setShowAdd] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const confirmDialog = useConfirm()

  const removeLocalRelationshipMirror = async (agentId?: number) => {
    const result = await window.memoryNotes?.list()
    if (!result?.ok) return
    const targets = result.data.filter(
      (note) =>
        note.memoryKey === 'relationship_state' &&
        (agentId === undefined || note.agentId === agentId),
    )
    await Promise.all(
      targets.map((note) => window.memoryNotes?.remove(note.id)),
    )
  }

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

  /** 删除单条角色长期记忆（带二次确认） */
  const handleRemoveLongTerm = async (item: AgentMemoryItem) => {
    if (
      !(await confirmDialog.confirm({
        title: '删除长期记忆',
        description: `删除后 AI 不会再用到这条记忆。\n\n${item.content.slice(0, 40)}`,
        status: 'warning',
        confirmText: '删除',
      }))
    ) {
      return
    }
    try {
      await longTerm.remove(item.id)
      if (item.memoryKey === 'relationship_state') {
        await removeLocalRelationshipMirror(item.agentId)
      }
      notify('记忆已删除')
    } catch {
      notify('删除失败，请稍后重试', 'error')
    }
  }

  /** 清空全部角色长期记忆（带二次确认） */
  const handleClearLongTerm = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '清空长期记忆',
        description: '将删除所有角色自动提炼的长期记忆，AI 会重新认识你。该操作不可恢复。',
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      await longTerm.clearAll()
      await removeLocalRelationshipMirror()
      notify('长期记忆已清空')
    } catch {
      notify('清空失败，请稍后重试', 'error')
    }
  }

  return (
    <SettingsPanel icon={<Brain className="size-5" />} title="记忆" desc="管理对话记忆与上下文，让 AI 更懂你">
      <div className="mt-5">
        <SettingGroup title="记忆数据">
          <SettingRow icon={<Brain className="size-4" />} label="已保存记忆" desc="保存在本机系统文件，离线可用">
            <span className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-primary)">
              {syncing && <Loader2 className="size-3 animate-spin" />}
              {loaded ? `${memories.length} 条` : '加载中…'}
            </span>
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

          <SettingRow icon={<Plus className="size-4" />} label="新增记忆片段" desc="手动添加一条长期有效的记忆">
            <button
              type="button"
              onClick={() => setShowAdd((value) => !value)}
              className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              {showAdd ? '取消' : '新增'}
            </button>
          </SettingRow>

          {showAdd && (
            <div className="border-t border-(--color-border) p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-(--color-text-primary)">
                <FileText className="size-3.5 text-(--color-accent)" />
                新增记忆片段
              </div>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={100}
                placeholder="标题（可选）"
                className="mb-2 w-full rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 py-2 text-xs text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
              />
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="记忆内容，例如：用户偏好简洁的界面"
                className="w-full resize-none rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 py-2 text-xs text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdd(false)
                    setTitle('')
                    setContent('')
                  }}
                  className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1.5 text-xs text-(--color-text-secondary)"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleAdd()}
                  disabled={submitting || !content.trim()}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {submitting && <Loader2 className="size-3 animate-spin" />}
                  保存
                </button>
              </div>
            </div>
          )}

          {memories.length > 0 && (
            <div className="border-t border-(--color-border) p-4">
              <div className="flex flex-col gap-2">
                {memories.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-(--color-border) bg-(--color-bg-secondary) px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-(--color-text-primary)">
                          {item.title || CATEGORY_LABELS[item.category] || '记忆'}
                        </span>
                        <span className="rounded-full bg-(--color-accent)/10 px-1.5 py-0.5 text-[9px] text-(--color-accent)">
                          {CATEGORY_LABELS[item.category] ?? item.category}
                        </span>
                      </div>
                      <p className="mt-0.5 break-words text-[11px] leading-relaxed text-(--color-text-secondary)">
                        {item.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleRemove(
                          item.id,
                          item.title || item.content.slice(0, 20),
                        )
                      }
                      className="shrink-0 cursor-pointer rounded-md p-1 text-(--color-text-secondary) transition-colors hover:bg-red-500/10 hover:text-red-500"
                      title="删除此记忆片段"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </SettingGroup>
      </div>

      {/* ── 角色长期记忆：对话中自动提炼，会真正参与后续回复 ── */}
      <div className="mt-6 border-t border-(--color-border) pt-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-(--color-text-primary)">角色长期记忆（自动提炼）</h3>
          <span className="flex items-center gap-1.5 text-xs text-(--color-text-secondary)">
            {longTerm.loading && <Loader2 className="size-3 animate-spin" />}
            {`${longTerm.total} 条`}
          </span>
        </div>
        <p className="mb-3 text-xs leading-relaxed text-(--color-text-secondary)">
          每轮对话结束后由 AI 自动提炼，按角色分别保存，并在后续对话中作为背景信息注入——聊天里显示的「长期记忆
          N」就是它。删除后不再参与对话。
        </p>

        {longTerm.items.length > 0 ? (
          <div className="flex flex-col gap-2">
            {longTerm.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="shrink-0 rounded-full bg-(--color-accent)/10 px-1.5 py-0.5 text-[10px] text-(--color-accent)">
                      {item.agentName}
                    </span>
                    <span className="shrink-0 rounded-full border border-(--color-border) px-1.5 py-0.5 text-[10px] text-(--color-text-secondary)">
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                    <span className="shrink-0 text-[10px] text-(--color-text-secondary)">
                      重要度 {item.importance}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-(--color-text-primary)">
                    {item.content}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveLongTerm(item)}
                  className="shrink-0 cursor-pointer rounded-md p-1 text-(--color-text-secondary) transition-colors hover:bg-red-500/10 hover:text-red-500"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-4 py-3 text-xs text-(--color-text-secondary)">
            暂无自动记忆，和角色聊几轮后会自动出现。
          </p>
        )}

        {longTerm.total > 0 && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={handleClearLongTerm}
              disabled={longTerm.clearing}
              className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-xs text-red-500 transition-colors hover:bg-red-500/10 disabled:opacity-50"
            >
              {longTerm.clearing ? '清空中…' : '清空长期记忆'}
            </button>
          </div>
        )}
      </div>

      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
