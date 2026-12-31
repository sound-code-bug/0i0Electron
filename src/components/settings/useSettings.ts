import { useCallback, useEffect, useRef, useState } from 'react'
import { getClientToken } from '@/services/api'
import { getSettings, updateSettings } from '@/services/api/client-settings'
import {
  loadWechatSelection,
  saveWechatSelection,
} from '@/services/wechat-selection'
import {
  isAccentColorId,
  syncAccentFromSettings,
  type AccentColorId,
} from '@/contexts/ThemeContext'

export type Language = 'zh-CN' | 'en-US'
export type FontSize = 'small' | 'medium' | 'large'
export type ModelId = 'fast' | 'balanced' | 'premium'
/** 主题颜色预设（与 ThemeContext 的圆点选项共用取值，默认品牌绿） */
export type AccentColor = AccentColorId
/** 点关闭按钮的行为：每次询问 / 直接最小化到托盘 / 直接退出 */
export type CloseBehavior = 'ask' | 'minimize' | 'quit'
/** 发送键：Enter 直接发送（Shift+Enter 换行）/ Ctrl+Enter 发送（Enter 换行） */
export type SendKey = 'enter' | 'ctrl-enter'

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
  /**
   * 普通语音回复（对话里的语音条）是否也应用上面的音色 / 语速。
   * 关闭时语音条跟随角色默认音色、语速 1；已合成的旧语音条不受影响。
   */
  applyToVoiceReply: boolean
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
  /** 点窗口关闭按钮的行为（弹窗里勾选「记住选择」时写入；本机设置，不上云） */
  closeBehavior: CloseBehavior
  /** 发送键 */
  sendKey: SendKey
  /** 开机自启（本机设置，不上云；实际登录项由主进程维护） */
  launchAtLogin: boolean
  /** 是否显示托盘图标（本机设置，不上云） */
  showTrayIcon: boolean
  /** 点最小化时收进托盘而不是任务栏（本机设置，不上云） */
  minimizeToTray: boolean
  /** 启动后自动检查更新（本机设置，不上云；手动检查不受影响） */
  autoCheckUpdate: boolean
  /** 保持唤醒：阻止系统息屏/休眠（本机设置，不上云；主进程 powerSaveBlocker） */
  keepAwake: boolean
  /** 全局快捷键 Ctrl+Shift+O 显示/隐藏主窗口（本机设置，不上云） */
  globalShortcut: boolean
  /** 被阻止访问的文件夹（本机设置，不上云；主进程路径判定读取） */
  blockedFolders: string[]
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
  sendKey: 'enter',
  launchAtLogin: false,
  showTrayIcon: true,
  minimizeToTray: false,
  autoCheckUpdate: true,
  keepAwake: false,
  globalShortcut: false,
  blockedFolders: [],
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
    applyToVoiceReply: false,
    speedVersion: 3,
  },
}

/**
 * 机器相关设置：只存本机（userData 文件 + localStorage 镜像），不上云。
 *
 * 开机自启 / 托盘 / 关闭行为 / 自动检查更新都跟这台电脑的系统状态绑定，
 * 同步到云端会让另一台机器的开关被覆盖、甚至和系统登录项对不上。
 * update() 上云前剔除这些字段，hydrate() 合并远端时也忽略它们；
 * 导出 / 导入同样不带（导入时如实提示已跳过）。
 */
export const LOCAL_ONLY_SETTING_KEYS = [
  'closeBehavior',
  'launchAtLogin',
  'showTrayIcon',
  'minimizeToTray',
  'autoCheckUpdate',
  'keepAwake',
  'globalShortcut',
  'blockedFolders',
] as const satisfies readonly (keyof AppSettings)[]

/** 剔除机器相关字段，得到可上云 / 可导出的设置子集 */
export function stripLocalOnlySettings(
  patch: Partial<AppSettings>,
): Partial<AppSettings> {
  const next = { ...patch }
  for (const key of LOCAL_ONLY_SETTING_KEYS) delete next[key]
  return next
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

function applySettingsToDocument(
  next: AppSettings,
  options: { syncAccent?: boolean } = {},
): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.fontSize = next.fontSize
  root.classList.toggle('reduce-motion', next.reduceMotion)
  // 主题色只在明确来源（跨窗口广播 / hydrate 合并 / 导入 / 恢复默认）时同步：
  // 组件挂载初期 settings 还是默认值，无条件同步会把用户存好的主题色刷回绿色。
  if (options.syncAccent && isAccentColorId(next.accentColor)) {
    syncAccentFromSettings(next.accentColor)
  }
}

/**
 * 把机器相关状态推送给主进程（关闭行为 / 托盘图标 / 最小化到托盘）。
 * 主进程启动默认托盘开、关闭行为 ask、最小化到托盘关，渲染层加载到
 * 保存值后必须推一次，之后每次改动也推；无 preload 环境（浏览器预览）
 * 或旧主进程缺 setMinimizeToTray 时静默跳过对应项。
 * 只推送、不回读：主进程不反向改渲染层设置，无环。
 */
function pushMachineSettingsToMain(next: AppSettings): void {
  try {
    window.appSettings?.setCloseBehavior(next.closeBehavior)
    window.appSettings?.setMinimizeToTray?.(next.minimizeToTray)
    void window.appSettings?.setTrayVisible(next.showTrayIcon).catch(() => {})
    // 保持唤醒 / 全局快捷键同样只推不回读；注册失败时通用页挂载会回读校正开关。
    void window.appSettings?.setKeepAwake?.(next.keepAwake).catch(() => {})
    void window.appSettings
      ?.setGlobalShortcut?.(next.globalShortcut)
      .catch(() => {})
  } catch {
    // 主进程接口异常不影响设置保存
  }
}

function notifySettingsSubscribers(next: AppSettings): void {
  for (const subscriber of settingsSubscribers) subscriber(next)
}

/**
 * 本窗口内共享的设置快照。
 *
 * 对话输入框（发送键）、语音条（音色/语速）、通话窗（自动开麦）都要读设置，
 * 但不能每个组件都走一遍 useSettings 的云端 hydrate。快照只从本机文件 /
 * localStorage 镜像加载一次（useSettings hydrate 后会把合并结果写回本机，
 * 所以本机值就是最新值），之后跟随设置窗口的跨窗口广播更新。
 * loaded 区分「还没读到本机值、暂时是默认值」与「已确认」，
 * 通话窗靠它等默认值就绪后再决定是否自动开麦，避免异步竞态。
 */
let cachedSettings: AppSettings | null = null
let cachedLoadPromise: Promise<AppSettings> | null = null

function rememberSettings(next: AppSettings, notify = false): void {
  cachedSettings = next
  if (notify) notifySettingsSubscribers(next)
}

function loadCachedSettings(): Promise<AppSettings> {
  if (cachedSettings) return Promise.resolve(cachedSettings)
  if (cachedLoadPromise) return cachedLoadPromise
  cachedLoadPromise = (async () => {
    let loaded = DEFAULT_SETTINGS
    try {
      if (hasElectronStorage()) {
        const stored =
          await window.settingsStorage!.loadSettings<Partial<AppSettings>>()
        loaded = mergeSettings(stored)
      } else {
        loaded = loadFallbackSettings()
      }
    } catch {
      // 读取失败保留默认值
    }
    // 加载期间若已收到设置窗口广播，以广播的新值为准，不被旧文件覆盖。
    if (!cachedSettings) cachedSettings = loaded
    return cachedSettings
  })()
  return cachedLoadPromise
}

/** 只读订阅当前设置快照（不落盘、不上云）；loaded=false 时值还是默认值。 */
export function useCachedSettings(): {
  settings: AppSettings
  loaded: boolean
} {
  const [settings, setSettings] = useState<AppSettings>(
    () => cachedSettings ?? DEFAULT_SETTINGS,
  )
  const [loaded, setLoaded] = useState(() => cachedSettings !== null)

  useEffect(() => {
    let alive = true
    const apply = (next: AppSettings) => {
      if (!alive) return
      setSettings(next)
      setLoaded(true)
    }
    settingsSubscribers.add(apply)
    bindSettingsWindowIpc()
    void loadCachedSettings().then(apply)
    return () => {
      alive = false
      settingsSubscribers.delete(apply)
    }
  }, [])

  return { settings, loaded }
}

/**
 * 语音通话 / 声音默认值（只读）。
 *
 * 对话页只需要这几项，不需要整套设置面板的写入能力。
 * 通话窗请用 useVoiceCallDefaultsState，等 loaded 后再定开麦初值。
 */
export function useVoiceCallDefaults(): VoiceCallSettings {
  return useCachedSettings().settings.voiceCall
}

/** 带加载状态的语音默认值：loaded 前不要用 autoMicrophone 等初值做决定。 */
export function useVoiceCallDefaultsState(): {
  defaults: VoiceCallSettings
  loaded: boolean
} {
  const { settings, loaded } = useCachedSettings()
  return { defaults: settings.voiceCall, loaded }
}

/** 发送键偏好（只读，供对话输入框按配置发送 / 换行）。 */
export function useSendKey(): SendKey {
  return useCachedSettings().settings.sendKey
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
  const boolOr = (value: unknown, fallback: boolean) =>
    typeof value === 'boolean' ? value : fallback
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    // 枚举与机器相关开关逐项校验：远端 / 导入文件里的脏值不能污染本机状态。
    closeBehavior:
      stored.closeBehavior === 'minimize' || stored.closeBehavior === 'quit'
        ? stored.closeBehavior
        : 'ask',
    sendKey: stored.sendKey === 'ctrl-enter' ? 'ctrl-enter' : 'enter',
    launchAtLogin: boolOr(stored.launchAtLogin, DEFAULT_SETTINGS.launchAtLogin),
    showTrayIcon: boolOr(stored.showTrayIcon, DEFAULT_SETTINGS.showTrayIcon),
    minimizeToTray: boolOr(
      stored.minimizeToTray,
      DEFAULT_SETTINGS.minimizeToTray,
    ),
    autoCheckUpdate: boolOr(
      stored.autoCheckUpdate,
      DEFAULT_SETTINGS.autoCheckUpdate,
    ),
    keepAwake: boolOr(stored.keepAwake, DEFAULT_SETTINGS.keepAwake),
    globalShortcut: boolOr(
      stored.globalShortcut,
      DEFAULT_SETTINGS.globalShortcut,
    ),
    blockedFolders: Array.isArray(stored.blockedFolders)
      ? stored.blockedFolders.filter(
          (item): item is string =>
            typeof item === 'string' && item.trim().length > 0,
        )
      : [],
    accentColor: isAccentColorId(stored.accentColor)
      ? stored.accentColor
      : DEFAULT_SETTINGS.accentColor,
    voiceCall: {
      ...DEFAULT_SETTINGS.voiceCall,
      ...storedVoiceCall,
      autoMicrophone: boolOr(
        storedVoiceCall.autoMicrophone,
        DEFAULT_SETTINGS.voiceCall.autoMicrophone,
      ),
      autoSpeaker: boolOr(
        storedVoiceCall.autoSpeaker,
        DEFAULT_SETTINGS.voiceCall.autoSpeaker,
      ),
      applyToVoiceReply: boolOr(
        storedVoiceCall.applyToVoiceReply,
        DEFAULT_SETTINGS.voiceCall.applyToVoiceReply,
      ),
      voice:
        typeof storedVoiceCall.voice === 'string' ? storedVoiceCall.voice : '',
      voiceModelId:
        typeof storedVoiceCall.voiceModelId === 'number'
          ? storedVoiceCall.voiceModelId
          : null,
      speed,
      speedVersion: 3,
    },
  }
}

export interface ImportedSettingsResult {
  /** 校验通过、可直接 update() 写入的设置 */
  patch: Partial<AppSettings>
  /** 文件里带了但属于机器相关、已跳过的字段 */
  skippedLocalKeys: string[]
  /** 类型不合法被剔除的字段 */
  invalidKeys: string[]
}

/**
 * 校验导入的设置 JSON（导出文件 { settings: {...} } 或裸设置对象都认）。
 *
 * 只接受已知字段且类型正确的项；未知字段忽略，机器相关字段跳过并报出来，
 * 类型不对的字段剔除并报出来，绝不把脏数据整包写进 AppSettings。
 * 文件结构完全不对（不是对象）时返回 null。
 */
export function sanitizeImportedSettings(
  input: unknown,
): ImportedSettingsResult | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const root = input as Record<string, unknown>
  const candidate =
    root.settings && typeof root.settings === 'object' && !Array.isArray(root.settings)
      ? (root.settings as Record<string, unknown>)
      : root

  const patch: Record<string, unknown> = {}
  const skippedLocalKeys: string[] = []
  const invalidKeys: string[] = []
  const localKeys = new Set<string>(LOCAL_ONLY_SETTING_KEYS)

  for (const [key, value] of Object.entries(candidate)) {
    if (localKeys.has(key)) {
      skippedLocalKeys.push(key)
      continue
    }
    if (!(key in DEFAULT_SETTINGS)) continue
    if (key === 'voiceCall') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        invalidKeys.push(key)
        continue
      }
      const voice = value as Record<string, unknown>
      const voicePatch: Record<string, unknown> = {}
      for (const [voiceKey, voiceValue] of Object.entries(voice)) {
        if (!(voiceKey in DEFAULT_SETTINGS.voiceCall)) continue
        const fallback =
          DEFAULT_SETTINGS.voiceCall[
            voiceKey as keyof VoiceCallSettings
          ]
        const valid =
          fallback === null
            ? voiceValue === null || typeof voiceValue === 'number'
            : typeof voiceValue === typeof fallback
        if (valid) voicePatch[voiceKey] = voiceValue
        else invalidKeys.push(`voiceCall.${voiceKey}`)
      }
      if (Object.keys(voicePatch).length > 0) {
        // 只保留文件里实际带的字段，调用方与当前 voiceCall 合并，
        // 避免文件只写了语速就把音色重置成默认。
        patch.voiceCall = voicePatch
      }
      continue
    }
    if (key === 'sendKey') {
      if (value === 'enter' || value === 'ctrl-enter') patch[key] = value
      else invalidKeys.push(key)
      continue
    }
    if (key === 'accentColor') {
      if (isAccentColorId(value)) patch[key] = value
      else invalidKeys.push(key)
      continue
    }
    const fallback = DEFAULT_SETTINGS[key as keyof AppSettings]
    const valid =
      fallback === null
        ? value === null || typeof value === 'number'
        : typeof value === typeof fallback &&
          (typeof value !== 'number' || Number.isFinite(value))
    if (valid) patch[key] = value
    else invalidKeys.push(key)
  }

  return {
    patch: patch as Partial<AppSettings>,
    skippedLocalKeys,
    invalidKeys,
  }
}

function bindSettingsWindowIpc(): void {
  if (settingsIpcBound || typeof window === 'undefined' || !window.ipcRenderer) return
  settingsIpcBound = true
  window.ipcRenderer.on('settings-window:changed', (_event: unknown, payload: unknown) => {
    if (!payload || typeof payload !== 'object') return
    // 主题模式 / 主题颜色消息由 ThemeContext 处理，不要当成设置项合并
    //（合并会把整份设置刷成默认值）。
    if ('__themeMode' in payload || '__themeAccent' in payload) return
    // 清除历史记录的跨窗口通知，由对话页处理，不是设置项。
    if ('__conversationsCleared' in payload) return
    const next = mergeSettings(payload as Partial<AppSettings>)
    // 只更新内存态与 DOM：不再回写、不再广播，避免两个窗口互相触发死循环。
    applySettingsToDocument(next, { syncAccent: true })
    rememberSettings(next, true)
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
            // 机器相关字段以本机为准：远端就算带了也忽略，不覆盖本机开关。
            next = mergeSettings({
              ...next,
              ...stripLocalOnlySettings(remote.data),
            })
          }
        } catch {
          // 网络失败时继续使用本地设置。
        }
      }
      if (mounted) {
        settingsRef.current = next
        setSettings(next)
        setLoaded(true)
        rememberSettings(next, true)
        applySettingsToDocument(next, { syncAccent: true })
        pushMachineSettingsToMain(next)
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
    rememberSettings(next, true)
    if (
      'closeBehavior' in patch ||
      'showTrayIcon' in patch ||
      'minimizeToTray' in patch ||
      'keepAwake' in patch ||
      'globalShortcut' in patch
    ) {
      pushMachineSettingsToMain(next)
    }
    // 主题色经设置导入等路径变更时同步到 CSS 变量（圆点点击已先行切换，重复同步无害）。
    if ('accentColor' in patch) {
      applySettingsToDocument(next, { syncAccent: true })
    }
    // 独立设置窗口里的改动广播给主窗口等其它窗口，让它们实时生效。
    void window.settingsWindow?.broadcastChange(next).catch(() => {})
    // 机器相关字段只存本机：上云前剔除，只改了本机字段时不发空请求。
    const cloudPatch = stripLocalOnlySettings(patch)
    if (getClientToken() && Object.keys(cloudPatch).length > 0) {
      void updateSettings(cloudPatch)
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
    rememberSettings(next, true)
    applySettingsToDocument(next, { syncAccent: true })
    pushMachineSettingsToMain(next)
    void window.settingsWindow?.broadcastChange(next).catch(() => {})
    if (getClientToken()) {
      // 恢复默认同样不把机器相关字段的默认值推上云覆盖其它机器。
      void updateSettings(stripLocalOnlySettings(next))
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
