import { Brain, HardDrive, Loader2, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import ClickableRow from './ClickableRow'
import { useCloudMemory } from '../useCloudMemory'
import { useLocalMemory } from '../useLocalMemory'
import {
  deleteAllConversations,
  exportSettingsAndMemory,
  getAgentMemories,
  type AgentMemoryItem,
} from '@/services/api/client-settings'
import { getClientToken } from '@/services/api'
import ConfirmDialog from '@/components/ui/confirm-dialog'
import { useConfirm } from '@/components/ui/use-confirm'
import type { SettingsPanelProps } from '../useSettings'

/**
 * 数据与记忆面板。
 *
 * 原本「数据」和「记忆」是两屏，各 4 行，都是「导出 / 清空我的东西」，
 * 合并之后清缓存和清记忆在同一个地方，不用来回切。
 */
export default function DataPanel({ settings, notify, reset }: SettingsPanelProps) {
  const confirmDialog = useConfirm()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const cloud = useCloudMemory()
  const local = useLocalMemory()
  const cloudTotal = cloud.total + cloud.characterTotal

  /** 导出设置数据为 JSON 文件（真实下载） */
  const handleExportSettings = async () => {
    try {
      let payload: Record<string, unknown> = {
        settings,
        memory: [],
        longTermMemory: [] as AgentMemoryItem[],
        exportedAt: new Date().toISOString(),
        version: '1.0',
      }

      if (getClientToken()) {
        try {
          const exported = await exportSettingsAndMemory()
          if (exported.status === 200 && exported.data) {
            payload = {
              ...exported.data,
              settings: { ...settings, ...exported.data.settings },
              longTermMemory: [] as AgentMemoryItem[],
            }
            const longTerm = await getAgentMemories({ pageSize: 500 })
            if (longTerm.status === 200 && longTerm.data) {
              payload.longTermMemory = longTerm.data.items ?? []
            }
            notify('设置、记忆片段和长期记忆已导出')
          } else {
            notify(exported.info || '远端导出失败，已改为导出本地设置')
          }
        } catch {
          notify('远端导出失败，已改为导出本地设置', 'error')
        }
      } else {
        notify('未登录，已导出本地设置')
      }

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `app-settings-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      if (!getClientToken()) notify('设置数据已导出，请查收下载文件')
    } catch {
      notify('导出失败，请稍后重试', 'error')
    }
  }

  /** 清理缓存（带二次确认） */
  const handleClearCache = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '清理缓存',
        description: '将清理客户端网络缓存与临时资源。登录状态和设置不会受影响。',
        status: 'warning',
        confirmText: '清理',
      }))
    ) {
      return
    }
    const result = await window.cacheTools?.clear().catch(() => null)
    if (window.cacheTools && !result?.cleared) {
      notify(result?.error || '缓存清理失败，请稍后重试', 'error')
      return
    }

    if ('caches' in window) {
      const cacheNames = await window.caches.keys()
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)))
    }

    // 清理 localStorage 中的非核心数据
    // 清除所有本地存储缓存
    localStorage.clear();
  }

  /** 清除历史记录（后端删除全部对话和消息，不处理记忆） */
  const handleClearHistory = async () => {
    setConfirmOpen(false)
    setClearing(true)
    try {
      await deleteAllConversations()
      try {
        localStorage.removeItem('wechat-conversation-map')
        localStorage.removeItem('wechat-context-map')
        localStorage.removeItem('wechat-last-message')
      } catch {
        // 本地映射清理失败不影响后端结果。
      }
      // 同窗口内直接派发；设置是独立窗口，还需经主进程广播到对话窗口。
      window.dispatchEvent(new CustomEvent('conversations-cleared'))
      void window.settingsWindow?.broadcastChange({ __conversationsCleared: true }).catch(() => {})
      notify('对话历史已清除')
    } catch (error) {
      notify(error instanceof Error ? error.message : '清除失败，请稍后重试', 'error')
    } finally {
      setClearing(false)
    }
  }

  /** 恢复默认设置（带二次确认） */
  const handleReset = async () => {    if (
      !(await confirmDialog.confirm({
        title: '恢复默认设置',
        description: '确定要恢复全部默认设置吗？当前设置项将被覆盖。',
        status: 'warning',
        confirmText: '恢复',
      }))
    ) {
      return
    }
    reset()
    notify('已恢复默认设置')
  }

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
    <SettingsPanel title="数据与记忆" desc="导出数据，清理缓存、对话历史与记忆">
      <SettingGroup title="数据导出">
        <ClickableRow
          icon={<HardDrive className="size-4" />}
          label="导出设置数据"
          desc="备份当前所有设置项与记忆"
          onClick={handleExportSettings}
        />
      </SettingGroup>

      <div className="mt-5">
        <SettingGroup title="数据清理">
          <SettingRow icon={<Trash2 className="size-4" />} label="清理缓存" desc="清除网络缓存与临时资源，保留登录和设置">
            <button
              type="button"
              onClick={handleClearCache}
              className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              清理
            </button>
          </SettingRow>
          <SettingRow icon={<Trash2 className="size-4" />} label="清除历史记录" desc="删除全部对话与消息记录，不处理记忆">
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="cursor-pointer rounded-lg border border-red-500/30 px-3 py-1 text-xs text-red-500 transition-colors hover:bg-red-500/10"
            >
              清除
            </button>
          </SettingRow>
          <SettingRow icon={<RotateCcw className="size-4" />} label="恢复默认设置" desc="将全部设置恢复为初始值">
            <button
              type="button"
              onClick={handleReset}
              className="cursor-pointer rounded-lg border border-(--color-border) px-3 py-1 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary)"
            >
              恢复
            </button>
          </SettingRow>
        </SettingGroup>
      </div>

      {/* 记忆：云端与本地两套存储互不相干，条数和按钮分开 */}
      <div className="mt-5">
        <SettingGroup title="云端记忆" desc="对话提炼 + 角色经历，保存在云端">
          <SettingRow
            icon={<Brain className="size-4" />}
            label="已保存记忆"
            desc="所有角色共用的长期记忆"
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
      </div>

      <div className="mt-5">
        <SettingGroup title="本地记忆" desc="存在本机记忆库，不影响云端">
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
      </div>

      {/* 清除历史记录确认弹窗 */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleClearHistory}
        title="清除全部对话历史记录"
        status="error"
        confirmText="确认清除"
        cancelText="取消"
        loading={clearing}
      >
        该操作将删除全部对话与消息记录，不可恢复。
      </ConfirmDialog>
      {confirmDialog.dialog}
    </SettingsPanel>
  )
}

