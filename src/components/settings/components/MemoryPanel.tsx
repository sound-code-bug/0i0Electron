import { Brain, HardDrive, Loader2, Trash2 } from 'lucide-react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import { useCloudMemory } from '../useCloudMemory'
import { useLocalMemory } from '../useLocalMemory'
import { useConfirm } from '@/components/ui/use-confirm'
import type { SettingsPanelProps } from '../useSettings'

/**
 * 记忆面板：云端与本地分开显示、分开清空。
 *
 * 云端 = agent_memories（对话提炼）+ character_memories（角色经历），
 * 本地 = 本机 Obsidian 兼容的记忆笔记库。
 * 两套存储互不相干，所以条数和按钮都分开，避免"清了一个另一个还在"。
 */
export default function MemoryPanel({ notify }: SettingsPanelProps) {
  const cloud = useCloudMemory()
  const local = useLocalMemory()
  const confirmDialog = useConfirm()

  const cloudTotal = cloud.total + cloud.characterTotal

  /** 清空云端全部记忆（带二次确认） */
  const handleClearCloud = async () => {
    if (cloudTotal === 0) {
      notify('暂无可清空的云端记忆')
      return
    }
    if (
      !(await confirmDialog.confirm({
        title: '清空云端记忆',
        description: `将删除云端保存的全部记忆（对话提炼 ${cloud.total} 条、角色经历 ${cloud.characterTotal} 条），所有角色都会重新认识你。该操作不可恢复。`,
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      await cloud.clearAll()
      notify('云端记忆已清空')
    } catch {
      notify('清空失败，请稍后重试', 'error')
    }
  }

  /** 清空本机记忆库（带二次确认） */
  const handleClearLocal = async () => {
    if (!local.available) {
      notify('当前客户端不支持本地记忆', 'error')
      return
    }
    if (local.total === 0) {
      notify('暂无可清空的本地记忆')
      return
    }
    if (
      !(await confirmDialog.confirm({
        title: '清空本地记忆',
        description: `将删除本机记忆库里的全部 ${local.total} 篇记忆笔记，不可恢复。清空前建议先在记忆库里备份。`,
        status: 'warning',
        confirmText: '清空',
      }))
    ) {
      return
    }
    try {
      const removed = await local.clearAll()
      notify(`本地记忆已清空（${removed} 篇）`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '清空失败，请稍后重试', 'error')
    }
  }

  return (
    <SettingsPanel title="记忆" desc="云端与本地分开保存，可以分别清空">
      <SettingGroup title="云端记忆">
        <SettingRow
          icon={<Brain className="size-4" />}
          label="已保存记忆"
          desc="对话提炼 + 角色经历，保存在云端"
        >
          <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-(--color-text-secondary)">
            {cloud.busy ? <Loader2 className="size-3 animate-spin" /> : null}
            {cloud.loaded ? `${cloudTotal} 条` : '加载中…'}
          </span>
        </SettingRow>
        <SettingRow
          icon={<Trash2 className="size-4" />}
          label="清空云端记忆"
          desc="删除云端全部记忆（含角色经历），AI 会重新认识你"
        >
          <button
            type="button"
            onClick={handleClearCloud}
            disabled={cloud.busy}
            className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-[12px] text-red-500 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            清空
          </button>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="本地记忆">
        <SettingRow
          icon={<HardDrive className="size-4" />}
          label="本地记忆笔记"
          desc={
            local.available
              ? '存在本机记忆库（文档/0i0-memory），可在 Obsidian 里直接看'
              : '当前环境没有本地记忆库'
          }
        >
          <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-(--color-text-secondary)">
            {local.busy ? <Loader2 className="size-3 animate-spin" /> : null}
            {local.available
              ? local.loaded
                ? `${local.total} 篇`
                : '加载中…'
              : '不可用'}
          </span>
        </SettingRow>
        <SettingRow
          icon={<Trash2 className="size-4" />}
          label="清空本地记忆"
          desc="删除本机记忆库里的全部记忆笔记，不影响云端"
        >
          <button
            type="button"
            onClick={handleClearLocal}
            disabled={!local.available || local.busy || local.total === 0}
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
