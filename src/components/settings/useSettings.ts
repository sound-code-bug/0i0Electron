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
/** 点关闭按钮的行为：每次询问 / 直接最小化到托盘 / 直接退出 */
export type CloseBehavior = 'ask' | 'minimize' | 'quit'

/**
 * 语音通话的默认行为。
 *
 * 通话面板里可以临时开关，但每次接通时用哪套初始值由这里决定：
 * 有人习惯一接起来就说话，也有人希望先看字幕再自己开麦克风。
 */
export interface VoiceCallSettings {
  /** 接通后默认打开麦克风 */
  autoMicrophone: boolean
  /** 接通后默认打开扬声器（关闭时只显示字幕不出声） */
  autoSpeaker: boolean
  /** 朗读音色，留空表示跟随后台 TTS 模型配置 */
  voice: string
  /** 朗读音色所属 TTS 模型 */
  voiceModelId: number | null
  /** 朗读语速，0.5 ~ 2.0 */
  speed: number
  /** 默认为 3；旧配置没有该字段或版本较低时，用于迁移历史默认速度 */
  speedVersion?: number
}

/** 全部可持久化设置项 */
export interface AppSettings {
  // 通用
  language: Language
  fontSize: FontSize
  reduceMotion: boolean
  autoSave: boolean
  /** 点窗口关闭按钮的行为（弹窗里勾选「记住选择」时写入） */
  closeBehavior: CloseBehavior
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
  /** 语音通话默认行为 */
  voiceCall: VoiceCallSettings
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'zh-CN',
  fontSize: 'medium',
  reduceMotion: false,
  autoSave: true,
  closeBehavior: 'ask',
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
  voiceCall: {
    autoMicrophone: true,
    autoSpeaker: true,
    voice: '',
    voiceModelId: null,
    speed: 0.95,
    speedVersion: 3,
  },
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

// ---------------------------------------------------------------------------
// 跨窗口同步
// 设置现在运行在独立系统窗口里，主窗口不再挂载 SettingsDialog，因此：
// - 字体大小 / 减弱动效这类「应用到 documentElement」的副作用必须下沉到这里，
//   由每个窗口各自执行；
// - 设置窗口的改动要广播给主窗口，主窗口实时更新内存态与 DOM。
// ---------------------------------------------------------------------------

type SettingsSubscriber = (next: AppSettings) => void
const settingsSubscribers = new Set<SettingsSubscriber>()
let settingsIpcBound = false

function applySettingsToDocument(next: AppSettings): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.fontSize = next.fontSize
  root.classList.toggle('reduce-motion', next.reduceMotion)
}

function notifySettingsSubscribers(next: AppSettings): void {
  for (const subscriber of settingsSubscribers) subscriber(next)
}

/** 只绑定一次：接收其它窗口（主进程转发）的设置变更。 */
/**
 * 只读订阅当前设置（不落盘、不加载）。
 *
 * 对话页只需要「语音通话默认值」这几项，不需要整套设置面板的写入能力。
 * 这里读一次内存/系统文件拿到初始值，之后跟随设置窗口的广播更新，
 * 避免在聊天页再起一份独立的加载流程。
 */
export function useVoiceCallDefaults(): VoiceCallSettings {
  const [value, setValue] = useState<VoiceCallSettings>(DEFAULT_SETTINGS.voiceCall)

  useEffect(() => {
    let alive = true
    const apply = (next: AppSettings) => {
      if (alive) setValue(next.voiceCall)
    }
    settingsSubscribers.add(apply)
    bindSettingsWindowIpc()

    void (async () => {
      try {
        if (hasElectronStorage()) {
          const stored = await window.settingsStorage!.loadSettings<Partial<AppSettings>>()
          if (alive) setValue(mergeSettings(stored).voiceCall)
          return
        }
        if (alive) setValue(loadFallbackSettings().voiceCall)
      } catch {
        // 读取失败保留默认值
      }
    })()

    return () => {
      alive = false
      settingsSubscribers.delete(apply)
    }
  }, [])

  return value
}

/**
 * 合并已保存的设置与默认值。
 *
 * 不能直接用 `{ ...DEFAULT_SETTINGS, ...stored }`：`voiceCall` 是嵌套对象，
 * 老用户的配置文件里没有这个字段时，浅合并会把整块写成 undefined，
 * 之后读 `settings.voiceCall.speed` 就会抛错；即便有对象只写了一部分字段，
 * 缺失的项也会变成 undefined。这里对已知的嵌套块逐字段兜底。
 */
function mergeSettings(stored: Partial<AppSettings> | null | undefined): AppSettings {
  if (!stored) return DEFAULT_SETTINGS
  const storedVoiceCall: Partial<VoiceCallSettings> =
    stored.voiceCall && typeof stored.voiceCall === 'object'
      ? stored.voiceCall
      : {}
  const storedSpeed = Number(storedVoiceCall.speed ?? DEFAULT_SETTINGS.voiceCall.speed)
  const speedVersion = Number(storedVoiceCall.speedVersion ?? 1)
  const speed =
    speedVersion < 2 && Math.abs(storedSpeed - 1) < 0.001
      ? 0.95
      : speedVersion < 3 && Math.abs(storedSpeed - 0.9) < 0.001
        ? 0.95
      : Number.isFinite(storedSpeed)
        ? storedSpeed
        : DEFAULT_SETTINGS.voiceCall.speed
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    voiceCall: {
      ...DEFAULT_SETTINGS.voiceCall,
      ...storedVoiceCall,
      speed,
      speedVersion: 3,
    },
  }
}

function bindSettingsWindowIpc(): void {
  if (settingsIpcBound || typeof window === 'undefined' || !window.ipcRenderer) return
  settingsIpcBound = true
  window.ipcRenderer.on('settings-window:changed', (_event: unknown, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return
    // 主题模式消息由 ThemeContext 处理，不要当成设置项合并。
    if ('__themeMode' in payload) return
    // 清除历史记录的跨窗口通知，由对话页处理，不是设置项。
    if ('__conversationsCleared' in payload) return
    const next = mergeSettings(payload as Partial<AppSettings>)
    // 只更新内存态与 DOM：不再回写、不再广播，避免两个窗口互相触发死循环。
    applySettingsToDocument(next)
    notifySettingsSubscribers(next)
  })
}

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
    return mergeSettings(JSON.parse(raw) as Partial<AppSettings>)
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

  // 接收其它窗口的设置变更（只订阅一次/实例）。
  useEffect(() => {
    bindSettingsWindowIpc()
    const subscriber: SettingsSubscriber = (next) => {
      settingsRef.current = next
      setSettings(next)
    }
    settingsSubscribers.add(subscriber)
    return () => {
      settingsSubscribers.delete(subscriber)
    }
  }, [])

  // 字体大小 / 减弱动效应用到文档根节点。
  // 之前这段写在 SettingsDialog 里；改成独立窗口后主窗口不再挂载弹窗，
  // 若不在这里执行，主窗口的字体设置会失效。
  useEffect(() => {
    applySettingsToDocument(settings)
  }, [settings.fontSize, settings.reduceMotion])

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
          if (stored) next = mergeSettings(stored)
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
            next = mergeSettings({ ...next, ...remote.data })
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
    // 独立设置窗口里的改动广播给主窗口等其它窗口，让它们实时生效。
    void window.settingsWindow?.broadcastChange(next).catch(() => {})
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
    // 深拷贝嵌套块：浅拷贝会让重置后的设置与 DEFAULT_SETTINGS 共用
    // 同一个 voiceCall 对象，之后任何一处修改都会污染默认值。
    const next = {
      ...DEFAULT_SETTINGS,
      voiceCall: { ...DEFAULT_SETTINGS.voiceCall },
    }
    settingsRef.current = next
    setSettings(next)
    persistLocal(next)
    void window.settingsWindow?.broadcastChange(next).catch(() => {})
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
