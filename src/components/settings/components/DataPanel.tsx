import { Database, HardDrive, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import SettingsPanel from './SettingsPanel'
import SettingGroup from './SettingGroup'
import SettingRow from './SettingRow'
import ClickableRow from './ClickableRow'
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

/** 数据管理面板：数据导出 / 缓存清理 / 恢复默认 */
export default function DataPanel({ settings, notify, reset }: SettingsPanelProps) {
  const confirmDialog = useConfirm()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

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
    const keysToKeep = [
      'app-settings',
      'haoka:client_token',
      'haoka:client_refresh_token',
      'ai-selection',
      'wechat-agent-selection',
    ]
    const allKeys = Object.keys(localStorage)
    let cleared = 0
    for (const key of allKeys) {
      if (!keysToKeep.includes(key)) {
        try {
          localStorage.removeItem(key)
          cleared++
        } catch {
          // 静默
        }
      }
    }
    notify(`缓存已清理${cleared > 0 ? `，移除 ${cleared} 项临时数据` : ''}`)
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
      window.dispatchEvent(new CustomEvent('conversations-cleared'))
      notify('对话历史已清除')
    } catch (error) {
      notify(error instanceof Error ? error.message : '清除失败，请稍后重试', 'error')
    } finally {
      setClearing(false)
    }
  }

  /** 恢复默认设置（带二次确认） */
  const handleReset = async () => {
    if (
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

  return (
    <SettingsPanel icon={<Database className="size-5" />} title="数据管理" desc="导出设置，清理缓存与对话历史">
      <SettingGroup title="数据导出">
        <ClickableRow
          icon={<HardDrive className="size-4" />}
          label="导出设置数据"
          desc="备份当前所有设置项"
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

      {/* 清除历史记录确认弹窗 */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleClearHistory}
        title="清除全部对话历史记录"
        description="该操作将删除全部对话与消息记录，不可恢复。"
        status="error"
        confirmText="确认清除"
        cancelText="取消"
        loading={clearing}
      />
      {confirmDialog.dialog}
    </SettingsPanel>
  )
}
