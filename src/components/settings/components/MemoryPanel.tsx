import { Brain, Loader2, Trash2 } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { useMemory } from '../useMemory'
import { useConfirm } from '@/components/ui/use-confirm'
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

/** 记忆面板：只保留「查看 / 删除单条 / 清空」，不再提供手工新增 */
export default function MemoryPanel({ notify }: SettingsPanelProps) {
  const { memories, loaded, syncing, remove, clearAll } = useMemory()
  const confirmDialog = useConfirm()

  /** 删除单条记忆（带二次确认） */
  const handleRemove = async (id: string, label: string) => {
    if (
      !(await confirmDialog.confirm({
        title: '删除记忆',
        description: `确定要删除「${label}」这条记忆吗？删除后 AI 不会再使用它。`,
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

  /** 清空全部记忆（带二次确认） */
  const handleClear = async () => {
    if (memories.length === 0) {
      notify('暂无可清空的记忆')
      return
    }
    if (
      !(await confirmDialog.confirm({
        title: '清空全部记忆',
        description: '确定要清空全部记忆吗？该操作不可恢复。',
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      await clearAll()
      notify('全部记忆已清空')
    } catch {
      notify('清空失败，请稍后重试', 'error')
    }
  }

  return (
    <SettingsPanel title="记忆" desc="管理 AI 记住的内容，删除后不会再被使用">
      <SettingGroup title="记忆数据">
        <SettingRow icon={<Brain className="size-4" />} label="已保存记忆" desc="保存在本机并同步到云端">
          <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-(--color-text-secondary)">
            {syncing ? <Loader2 className="size-3 animate-spin" /> : null}
            {loaded ? `${memories.length} 条` : '加载中…'}
          </span>
        </SettingRow>
        <SettingRow icon={<Trash2 className="size-4" />} label="清空记忆" desc="删除全部记忆，AI 会重新认识你">
          <button
            type="button"
            onClick={handleClear}
            className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-[12px] text-red-500 transition-colors hover:bg-red-500/10"
          >
            清空
          </button>
        </SettingRow>
      </SettingGroup>

      <div className="mt-6">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h3 className="text-[12px] font-medium text-(--color-text-primary)">记忆列表</h3>
          <span className="text-[11px] tabular-nums text-(--color-text-secondary)">
            {memories.length} 条
          </span>
        </div>

        {memories.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-primary)/40">
            <div className="flex flex-col divide-y divide-(--color-border)">
              {memories.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] text-(--color-text-primary)">
                        {item.title || CATEGORY_LABELS[item.category] || '记忆'}
                      </span>
                      <span className="rounded-full bg-(--color-accent)/10 px-1.5 py-0.5 text-[10px] text-(--color-accent)">
                        {CATEGORY_LABELS[item.category] ?? item.category}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-[11.5px] leading-4 text-(--color-text-secondary)">
                      {item.content}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemove(item.id, item.title || item.content.slice(0, 20))}
                    className="shrink-0 cursor-pointer rounded-lg border border-red-500/25 px-2.5 py-1 text-[11.5px] text-red-500 transition-colors hover:bg-red-500/10"
                  >
                    删除记忆
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-(--color-border) px-4 py-8 text-center text-[12px] text-(--color-text-secondary)">
            {loaded ? '暂无记忆，和 AI 聊几轮后会自动出现' : '正在加载记忆…'}
          </div>
        )}
      </div>

      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
