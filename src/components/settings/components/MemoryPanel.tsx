import { Brain, Loader2, Trash2 } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { useCloudMemory } from '../useCloudMemory'
import { useConfirm } from '@/components/ui/use-confirm'
import type { SettingsPanelProps } from '../useSettings'

/** 记忆面板：只保留「云端记忆条数 / 清空云端记忆」，不再展示列表，也不在本地记录 */
export default function MemoryPanel({ notify }: SettingsPanelProps) {
  const { total, loaded, busy, clearAll } = useCloudMemory()
  const confirmDialog = useConfirm()

  /** 清空云端全部记忆（带二次确认） */
  const handleClear = async () => {
    if (total === 0) {
      notify('暂无可清空的记忆')
      return
    }
    if (
      !(await confirmDialog.confirm({
        title: '清空云端记忆',
        description: `将删除云端保存的全部 ${total} 条角色记忆，所有角色都会重新认识你。该操作不可恢复。`,
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      await clearAll()
      notify('云端记忆已清空')
    } catch {
      notify('清空失败，请稍后重试', 'error')
    }
  }

  return (
    <SettingsPanel title="记忆" desc="查看云端保存的记忆数量，或清空让 AI 重新认识你">
      <SettingGroup title="记忆数据">
        <SettingRow
          icon={<Brain className="size-4" />}
          label="已保存记忆"
          desc="保存在云端，由对话自动提炼"
        >
          <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-(--color-text-secondary)">
            {busy ? <Loader2 className="size-3 animate-spin" /> : null}
            {loaded ? `${total} 条` : '加载中…'}
          </span>
        </SettingRow>
        <SettingRow
          icon={<Trash2 className="size-4" />}
          label="清空记忆"
          desc="删除云端的全部记忆，AI 会重新认识你"
        >
          <button
            type="button"
            onClick={handleClear}
            disabled={busy}
            className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-[12px] text-red-500 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            清空
          </button>
        </SettingRow>
      </SettingGroup>

      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
