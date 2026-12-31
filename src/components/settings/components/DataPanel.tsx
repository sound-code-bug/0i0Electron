import { Brain, FolderOpen, HardDrive, Loader2, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import {
  sanitizeImportedSettings,
  stripLocalOnlySettings,
  type SettingsPanelProps,
} from '../useSettings'
import { useTheme } from '@/contexts/ThemeContext'
import {
  openDataDirectory,
  readCacheSize,
  syncCloseBehavior,
  writeLaunchAtLogin,
  writeTrayState,
} from '@/services/system-settings'

/**
 * 清理缓存时允许删除的 localStorage 键：只删名字里明确是缓存的，
 * 登录令牌、app-settings 设置镜像、主题、对话草稿、微信映射一律保留。
 * 旧实现 localStorage.clear() 会把登录和设置一起清掉，是误伤。
 */
function isCacheStorageKey(key: string): boolean {
  const lower = key.toLowerCase()
  return (
    lower.includes('cache') ||
    lower.startsWith('0i0:voice-bar') ||
    lower.startsWith('message-cache') ||
    lower.startsWith('conversation-list-cache')
  )
}

function clearCacheStorageKeys(storage: Storage): number {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i)
    if (key && isCacheStorageKey(key)) keys.push(key)
  }
  keys.forEach((key) => storage.removeItem(key))
  return keys.length
}

/** 字节数转可读大小 */
function formatCacheSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let size = bytes / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`
}

/**
 * 数据与记忆面板。
 *
 * 原本「数据」和「记忆」是两屏，各 4 行，都是「导出 / 清空我的东西」，
 * 合并之后清缓存和清记忆在同一个地方，不用来回切。
 */
export default function DataPanel({ settings, update, notify, reset }: SettingsPanelProps) {
  const { setMode, setAccent } = useTheme()
  const importInputRef = useRef<HTMLInputElement>(null)
  /** 缓存大小（字节）；null = 接口未就绪或无法统计，显示「未知」不假装 */
  const [cacheSize, setCacheSize] = useState<number | null>(null)
  const [cacheSizeLoaded, setCacheSizeLoaded] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const confirmDialog = useConfirm()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const cloud = useCloudMemory()
  const local = useLocalMemory()
  const cloudTotal = cloud.total + cloud.characterTotal

  const refreshCacheSize = async () => {
    try {
      setCacheSize(await readCacheSize())
    } catch {
      setCacheSize(null)
    } finally {
      setCacheSizeLoaded(true)
    }
  }

  useEffect(() => {
    void refreshCacheSize()
    // 挂载时读一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 导出设置数据为 JSON 文件（真实下载） */
  const handleExportSettings = async () => {
    try {
      // 导出不带机器相关设置（开机自启/托盘等只属于这台电脑），导入时也会跳过。
      let payload: Record<string, unknown> = {
        settings: stripLocalOnlySettings(settings),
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
              settings: stripLocalOnlySettings({
                ...settings,
                ...exported.data.settings,
              }),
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

  /**
   * 清理缓存（带二次确认）：只清网络缓存、Cache Storage 与名字明确是
   * 缓存的本地键；登录状态、设置、主题、草稿一律保留（旧实现
   * localStorage.clear() 会误伤登录与设置）。完成后如实提示结果。
   */
  const handleClearCache = async () => {
    if (clearingCache) return
    if (
      !(await confirmDialog.confirm({
        title: '清理缓存',
        description:
          '将清理客户端网络缓存与临时资源。登录状态、设置和对话草稿不会受影响。',
        status: 'warning',
        confirmText: '清理',
      }))
    ) {
      return
    }
    setClearingCache(true)
    try {
      const result = await window.cacheTools?.clear().catch(() => null)
      if (window.cacheTools && !result?.cleared) {
        notify(result?.error || '缓存清理失败，请稍后重试', 'error')
        return
      }

      if ('caches' in window) {
        const cacheNames = await window.caches.keys()
        await Promise.all(cacheNames.map((name) => window.caches.delete(name)))
      }

      const removedKeys =
        clearCacheStorageKeys(localStorage) +
        clearCacheStorageKeys(sessionStorage)
      await refreshCacheSize()
      notify(
        removedKeys > 0
          ? `缓存已清理（本地缓存项 ${removedKeys} 个），登录和设置已保留`
          : '缓存已清理，登录和设置已保留',
      )
    } catch {
      notify('缓存清理失败，请稍后重试', 'error')
    } finally {
      setClearingCache(false)
    }
  }

  /** 打开应用数据目录（主进程接口未就绪时如实提示，不假装打开） */
  const handleOpenDataDirectory = async () => {
    try {
      const opened = await openDataDirectory()
      if (opened === null) {
        notify('当前客户端版本暂不支持打开数据目录', 'error')
        return
      }
      if (!opened) notify('打开数据目录失败，请稍后重试', 'error')
    } catch (error) {
      notify(
        error instanceof Error ? error.message : '打开数据目录失败，请稍后重试',
        'error',
      )
    }
  }

  /**
   * 导入设置：选 JSON 文件 → 校验（已知字段 + 类型）→ 确认后写入。
   * 机器相关字段跳过、类型不对的字段剔除，确认框里如实说明。
   */
  const handleImportFile = async (file: File) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      notify('文件不是有效的 JSON，导入已取消', 'error')
      return
    }
    const result = sanitizeImportedSettings(parsed)
    if (!result || Object.keys(result.patch).length === 0) {
      notify('文件里没有可导入的设置项，导入已取消', 'error')
      return
    }
    const notes: string[] = [
      `将导入 ${Object.keys(result.patch).length} 项设置并覆盖当前值。`,
    ]
    if (result.skippedLocalKeys.length > 0) {
      notes.push(
        `机器相关设置（${result.skippedLocalKeys.join('、')}）只属于原电脑，已跳过。`,
      )
    }
    if (result.invalidKeys.length > 0) {
      notes.push(`以下字段格式不正确，已剔除：${result.invalidKeys.join('、')}。`)
    }
    if (
      !(await confirmDialog.confirm({
        title: '导入设置',
        description: notes.join(''),
        status: 'warning',
        confirmText: '导入',
      }))
    ) {
      return
    }
    update(
      result.patch.voiceCall
        ? {
            ...result.patch,
            voiceCall: { ...settings.voiceCall, ...result.patch.voiceCall },
          }
        : result.patch,
    )
    notify('设置已导入并生效')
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

  /**
   * 恢复默认设置（带二次确认）：含主题模式重置为跟随系统，
   * 机器相关项（关闭行为/开机自启/托盘）同步回主进程默认值。
   */
  const handleReset = async () => {
    if (
      !(await confirmDialog.confirm({
        title: '恢复默认设置',
        description:
          '确定要恢复全部默认设置吗？当前设置项将被覆盖，主题模式恢复为跟随系统，主题颜色恢复为品牌绿。',
        status: 'warning',
        confirmText: '恢复',
      }))
    ) {
      return
    }
    reset()
    setMode('system')
    setAccent('default')
    // 主进程接口未就绪时只恢复本机偏好；就绪时把系统状态一并恢复默认。
    void Promise.allSettled([
      syncCloseBehavior('ask'),
      writeLaunchAtLogin(false),
      writeTrayState({ showTrayIcon: true, minimizeToTray: false }),
    ])
    notify('已恢复默认设置（含主题模式与主题颜色）')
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
      <SettingGroup title="数据导出与导入">
        <ClickableRow
          icon={<HardDrive className="size-[18px]" />}
          label="导出设置数据"
          desc="备份当前设置项与记忆（不含开机运行等机器相关设置）"
          onClick={handleExportSettings}
        />
        <ClickableRow
          icon={<Upload className="size-[18px]" />}
          label="导入设置"
          desc="选择之前导出的 JSON 文件，校验后覆盖当前设置"
          onClick={() => importInputRef.current?.click()}
        />
        <ClickableRow
          icon={<FolderOpen className="size-[18px]" />}
          label="打开数据目录"
          desc="在文件管理器中查看本机应用数据"
          onClick={() => void handleOpenDataDirectory()}
        />
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="选择要导入的设置文件"
          onChange={(event) => {
            const file = event.target.files?.[0]
            // 清空 value，同一文件可重复选择导入
            event.target.value = ''
            if (file) void handleImportFile(file)
          }}
        />
      </SettingGroup>

      <SettingGroup title="数据清理">
          <SettingRow
            icon={<Trash2 className="size-4" />}
            label="清理缓存"
            desc={`清除网络缓存与临时资源，保留登录和设置 · 当前缓存 ${
              !cacheSizeLoaded
                ? '统计中…'
                : cacheSize === null
                  ? '大小未知'
                  : formatCacheSize(cacheSize)
            }`}
          >
            <button
              type="button"
              onClick={() => void handleClearCache()}
              disabled={clearingCache}
              className="settings-btn"
            >
              {clearingCache ? '清理中…' : '清理'}
            </button>
          </SettingRow>
          <SettingRow icon={<Trash2 className="size-4" />} label="清除历史记录" desc="删除全部对话与消息记录，不处理记忆">
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="settings-btn settings-btn-danger"
            >
              清除
            </button>
          </SettingRow>
          <SettingRow icon={<RotateCcw className="size-[18px]" />} label="恢复默认设置" desc="将全部设置恢复为初始值，主题模式跟随系统、主题颜色恢复品牌绿">
            <button
              type="button"
              onClick={handleReset}
              className="settings-btn"
            >
              恢复
            </button>
          </SettingRow>
        </SettingGroup>

      {/* 记忆：云端与本地两套存储互不相干，条数和按钮分开 */}
      <SettingGroup title="云端记忆" desc="对话提炼 + 角色经历，保存在云端">
          <SettingRow
            icon={<Brain className="size-[18px]" />}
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
              className="settings-btn settings-btn-danger"
            >
              清空
            </button>
          </SettingRow>
        </SettingGroup>

      <SettingGroup title="本地记忆" desc="存在本机记忆库，不影响云端">
          <SettingRow
            icon={<HardDrive className="size-[18px]" />}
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
              className="settings-btn settings-btn-danger"
            >
              清空
            </button>
          </SettingRow>
        </SettingGroup>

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

