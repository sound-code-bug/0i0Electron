import { useCallback, useEffect, useRef, useState } from 'react'
import { getClientToken } from '@/services/api'
import { getSettings, updateSettings } from '@/services/api/client-settings'
import {
  loadWechatSelection,
  saveWechatSelection,
} from '@/services/wechat-selection'

export type Language = 'zh-CN' | 'en-US'
export type FontSize = 'small' | 'medium' | 'large'
export type ModelId = 'fast' | 'balanced' | 'premium'
export type AccentColor = 'default' | 'violet' | 'rose' | 'amber' | 'cyan'

/** 全部可持久化设置项 */
export interface AppSettings {
  // 通用
  language: Language
  fontSize: FontSize
  reduceMotion: boolean
  autoSave: boolean
  // 通知
  notifications: boolean
  storyPush: boolean
  sound: boolean
  messagePreview: boolean
  // 智能体
  /** 默认智能体 id（对应后端 /client/agents 的真实 agent，null 表示未指定） */
  defaultAgentId: number | null
  /** 默认智能体名称（仅用于展示，避免列表未加载时空白） */
  defaultAgentName: string
  /** 微信对话专用角色 id（null 表示跟随默认角色） */
  wechatAgentId: number | null
  /** 微信对话专用角色名称 */
  wechatAgentName: string
  autoScroll: boolean
  quickReply: boolean
  // 个性化
  accentColor: AccentColor
  personalizedRec: boolean
  newContentPush: boolean
  // 记忆
  longTermMemory: boolean
  autoSummarize: boolean
  /** 是否允许定时任务在后台自动调用模型；默认关闭以控制 Token 消耗 */
  backgroundLearningEnabled: boolean
  // 模型
  modelId: ModelId
  temperature: number
  maxTokens: number
  // 安全
  twoFactor: boolean
  loginAlert: boolean
  // 隐私
  profileVisible: boolean
  onlineStatus: boolean
  readReceipts: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'zh-CN',
  fontSize: 'medium',
  reduceMotion: false,
  autoSave: true,
  notifications: true,
  storyPush: true,
  sound: false,
  messagePreview: true,
  defaultAgentId: null,
  defaultAgentName: '',
  wechatAgentId: null,
  wechatAgentName: '',
  autoScroll: true,
  quickReply: true,
  accentColor: 'default',
  personalizedRec: true,
  newContentPush: true,
  longTermMemory: true,
  /** 默认开启：与服务端「未设置时按开启处理」保持一致 */
  autoSummarize: true,
  backgroundLearningEnabled: false,
  modelId: 'balanced',
  temperature: 0.7,
  maxTokens: 2048,
  twoFactor: false,
  loginAlert: true,
  profileVisible: true,
  onlineStatus: true,
  readReceipts: false,
}

/** 设置面板统一入参 */
export interface SettingsPanelProps {
  settings: AppSettings
  /** 局部更新设置，实时生效并持久化（本地系统文件优先，异步同步数据库） */
  update: (patch: Partial<AppSettings>) => void
  /** 云端同步失败提示；本地保存仍然成功 */
  syncError?: string
  /** 轻提示：操作成功 / 校验错误 */
  notify: (message: string, type?: 'success' | 'error') => void
  /** 恢复全部默认设置 */
  reset: () => void
}

/** localStorage 兜底键（无 Electron 环境时，例如浏览器预览调试） */
const FALLBACK_STORAGE_KEY = 'app-settings'

/** 是否处于 Electron 渲染进程环境（可用 window.settingsStorage 系统文件存储） */
function hasElectronStorage(): boolean {
  return typeof window !== 'undefined' && !!window.settingsStorage
}

/** 浏览器兜底：从 localStorage 读取 */
function loadFallbackSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** 浏览器兜底：写入 localStorage */
function saveFallbackSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // 忽略写入失败（例如隐私模式禁用存储）
  }
}

/**
 * 设置状态管理：
 * - Electron 环境：持久化到系统文件（userData/app-settings.json，经 window.settingsStorage），
 *   写入成功后异步同步到后端数据库（双重保险，离线也可用）；
 * - 浏览器环境（无 Electron API 时）：回退到 localStorage，便于纯网页调试。
 * 变更实时生效，应用重启后从系统文件恢复。
 */
export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const [syncError, setSyncError] = useState('')
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS)

  /** 本机持久化：系统文件优先；同时镜像到 localStorage 供通知服务等同步读取。 */
  const persistLocal = useCallback((next: AppSettings) => {
    saveFallbackSettings(next)
    if (hasElectronStorage()) {
      void window.settingsStorage!.saveSettings(next).catch(() => {})
    }
  }, [])

  // 启动时加载：优先读取系统文件，失败/不存在时使用 localStorage 兜底或默认值
  useEffect(() => {
    let mounted = true
    async function hydrate() {
      let next = DEFAULT_SETTINGS
      if (hasElectronStorage()) {
        try {
          const stored = await window.settingsStorage!.loadSettings<Partial<AppSettings>>()
          if (stored) next = { ...DEFAULT_SETTINGS, ...stored }
        } catch {
          // 系统文件读取失败，保留默认值
        }
      } else {
        next = loadFallbackSettings()
      }
      const localWechat = loadWechatSelection()
      if (next.wechatAgentId === null && localWechat.agentId) {
        next = {
          ...next,
          wechatAgentId: localWechat.agentId,
          wechatAgentName: localWechat.agentName ?? '',
        }
      }
      if (getClientToken()) {
        try {
          const remote = await getSettings()
          if (remote.status === 200 && remote.data) {
            next = { ...next, ...remote.data }
          }
        } catch {
          // 网络失败时继续使用本地设置。
        }
      }
      if (mounted) {
        settingsRef.current = next
        setSettings(next)
        setLoaded(true)
        // 把远端/系统文件合并后的最终值写回两处，避免两条存储链分叉。
        persistLocal(next)
      }
    }
    hydrate()
    return () => {
      mounted = false
    }
  }, [persistLocal])

  const update = useCallback((patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch }
    settingsRef.current = next
    setSettings(next)
    persistLocal(next)
    if (getClientToken()) {
      void updateSettings(patch)
        .then((result) => {
          if (result.status !== 200) {
            setSyncError(result.info || '设置已保存在本机，但云端同步失败')
          } else {
            setSyncError('')
          }
        })
        .catch(() => {
          setSyncError('设置已保存在本机，但云端同步失败')
        })
    }
  }, [persistLocal])

  const reset = useCallback(() => {
    const next = { ...DEFAULT_SETTINGS }
    settingsRef.current = next
    setSettings(next)
    persistLocal(next)
    if (getClientToken()) {
      void updateSettings(next)
        .then((result) => {
          if (result.status !== 200) {
            setSyncError(result.info || '设置已保存在本机，但云端同步失败')
          } else {
            setSyncError('')
          }
        })
        .catch(() => {
          setSyncError('设置已保存在本机，但云端同步失败')
        })
    }
  }, [persistLocal])

  // 微信消息路由读取 localStorage，设置加载或变更后保持两者同步。
  useEffect(() => {
    if (!loaded) return
    saveWechatSelection({
      agentId: settings.wechatAgentId ?? undefined,
      agentName: settings.wechatAgentName || undefined,
    })
  }, [loaded, settings.wechatAgentId, settings.wechatAgentName])

  return { settings, update, reset, syncError }
}
