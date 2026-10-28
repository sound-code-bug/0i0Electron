import type {
  ClientRuntimeContext,
  LocalVoiceConfig,
  LocalVoiceEndpointConfig,
  LocalVoiceMode,
  LocalVoicePreferences,
  LocalVoiceSynthesizeResponse,
} from '@/types/local-voice'

const STORAGE_KEY = '0i0-local-voice-config'
const CONFIG_EVENT = '0i0-local-voice-config-changed'

function defaultEndpoint(
  protocol: LocalVoiceEndpointConfig['protocol'],
  style = '',
): LocalVoiceEndpointConfig {
  return {
    endpoint: '',
    protocol,
    voice: protocol === 'openai' ? 'alloy' : '',
    model: protocol === 'openai' ? 'tts-1' : '',
    refAudioPath: '',
    promptText: '',
    style,
    format: 'wav',
  }
}

export const DEFAULT_LOCAL_VOICE_CONFIG: LocalVoiceConfig = {
  enabled: false,
  autoSpeak: false,
  autoSing: true,
  voiceBubble: true,
  speech: defaultEndpoint('openai'),
  singing: defaultEndpoint('generic', 'pop'),
  agentProfiles: {},
}

function normalizeEndpoint(
  value: unknown,
  fallback: LocalVoiceEndpointConfig,
): LocalVoiceEndpointConfig {
  if (!value || typeof value !== 'object') return { ...fallback }
  const row = value as Partial<LocalVoiceEndpointConfig>
  const protocol =
    row.protocol === 'gpt-sovits' ||
    row.protocol === 'generic' ||
    row.protocol === 'openai'
      ? row.protocol
      : fallback.protocol
  return {
    endpoint: String(row.endpoint ?? fallback.endpoint),
    protocol,
    voice: String(row.voice ?? fallback.voice),
    model: String(row.model ?? fallback.model),
    refAudioPath: String(row.refAudioPath ?? fallback.refAudioPath),
    promptText: String(row.promptText ?? fallback.promptText),
    style: String(row.style ?? fallback.style),
    format: String(row.format ?? fallback.format) || 'wav',
  }
}

function normalizePreferences(
  value: unknown,
  fallback: LocalVoicePreferences,
): LocalVoicePreferences {
  if (!value || typeof value !== 'object') {
    return structuredClone(fallback)
  }
  const row = value as Partial<LocalVoicePreferences>
  return {
    enabled:
      typeof row.enabled === 'boolean' ? row.enabled : fallback.enabled,
    autoSpeak:
      typeof row.autoSpeak === 'boolean' ? row.autoSpeak : fallback.autoSpeak,
    autoSing:
      typeof row.autoSing === 'boolean' ? row.autoSing : fallback.autoSing,
    voiceBubble:
      typeof row.voiceBubble === 'boolean'
        ? row.voiceBubble
        : fallback.voiceBubble,
    speech: normalizeEndpoint(
      row.speech,
      fallback.speech,
    ),
    singing: normalizeEndpoint(
      row.singing,
      fallback.singing,
    ),
  }
}

export function normalizeLocalVoiceConfig(
  value: unknown,
): LocalVoiceConfig {
  if (!value || typeof value !== 'object') {
    return structuredClone(DEFAULT_LOCAL_VOICE_CONFIG)
  }
  const row = value as Partial<LocalVoiceConfig>
  const global = normalizePreferences(row, DEFAULT_LOCAL_VOICE_CONFIG)
  const profiles: Record<string, LocalVoicePreferences> = {}
  if (row.agentProfiles && typeof row.agentProfiles === 'object') {
    for (const [agentId, profile] of Object.entries(row.agentProfiles)) {
      if (!/^\d+$/.test(agentId)) continue
      profiles[agentId] = normalizePreferences(profile, global)
    }
  }
  return { ...global, agentProfiles: profiles }
}

export function loadLocalVoiceConfig(): LocalVoiceConfig {
  if (typeof window === 'undefined') {
    return structuredClone(DEFAULT_LOCAL_VOICE_CONFIG)
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return normalizeLocalVoiceConfig(raw ? JSON.parse(raw) : null)
  } catch {
    return structuredClone(DEFAULT_LOCAL_VOICE_CONFIG)
  }
}

export function saveLocalVoiceConfig(
  next: LocalVoiceConfig,
): LocalVoiceConfig {
  const normalized = normalizeLocalVoiceConfig(next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
      window.dispatchEvent(new CustomEvent(CONFIG_EVENT))
    } catch {
      // 本地存储不可用时仍允许当前页面临时使用。
    }
  }
  return normalized
}

export function subscribeLocalVoiceConfig(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(CONFIG_EVENT, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(CONFIG_EVENT, callback)
    window.removeEventListener('storage', callback)
  }
}

export function localVoiceAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.localVoiceTools)
}

export function effectiveLocalVoiceConfig(
  agentId?: number | null,
  config = loadLocalVoiceConfig(),
): LocalVoiceConfig {
  if (!agentId || agentId <= 0) return config
  const profile = config.agentProfiles[String(agentId)]
  if (!profile) return config
  return {
    ...config,
    ...profile,
  }
}

export function saveAgentVoicePreferences(
  agentId: number,
  preferences: LocalVoicePreferences,
): LocalVoiceConfig {
  if (!Number.isInteger(agentId) || agentId <= 0) {
    throw new Error('Agent ID 无效')
  }
  const current = loadLocalVoiceConfig()
  return saveLocalVoiceConfig({
    ...current,
    agentProfiles: {
      ...current.agentProfiles,
      [String(agentId)]: structuredClone(preferences),
    },
  })
}

export function clearAgentVoicePreferences(agentId: number): LocalVoiceConfig {
  const current = loadLocalVoiceConfig()
  const profiles = { ...current.agentProfiles }
  delete profiles[String(agentId)]
  return saveLocalVoiceConfig({ ...current, agentProfiles: profiles })
}

export function getClientRuntimeContext(
  agentId?: number | null,
): ClientRuntimeContext {
  const config = effectiveLocalVoiceConfig(agentId)
  return {
    name: '0i0',
    kind:
      typeof window !== 'undefined' && window.ipcRenderer
        ? 'electron'
        : 'web',
    platform:
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent
        : 'unknown',
    capabilities: {
      desktop_tools:
        typeof window !== 'undefined' && Boolean(window.desktopTools),
      browser_tools:
        typeof window !== 'undefined' && Boolean(window.browserView),
      terminal:
        typeof window !== 'undefined' && Boolean(window.terminalTools),
      local_speech:
        config.enabled && Boolean(config.speech.endpoint.trim()),
      speech_autoplay:
        config.enabled &&
        config.autoSpeak &&
        Boolean(config.speech.endpoint.trim()),
      voice_bubble: config.enabled && config.voiceBubble,
      local_singing:
        config.enabled && Boolean(config.singing.endpoint.trim()),
    },
  }
}

let activeRequestId = ''
let activeAudio: HTMLAudioElement | null = null
let activeObjectUrl = ''
let activePlaybackResolve: (() => void) | null = null
const audioCache = new Map<string, { bytes: Uint8Array; mime: string }>()

export function stopLocalVoice(): void {
  if (activeRequestId && window.localVoiceTools) {
    void window.localVoiceTools.cancel(activeRequestId)
  }
  activeRequestId = ''
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.src = ''
    activeAudio = null
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl)
    activeObjectUrl = ''
  }
  activePlaybackResolve?.()
  activePlaybackResolve = null
}

function makeRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `voice-${crypto.randomUUID()}`
  }
  return `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  }
  if (Array.isArray(value)) return Uint8Array.from(value)
  if (value && typeof value === 'object') {
    const numeric = Object.values(value as Record<string, unknown>)
    if (numeric.every((item) => typeof item === 'number')) {
      return Uint8Array.from(numeric as number[])
    }
  }
  return new Uint8Array()
}

export function cleanTextForVoice(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '。')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+])\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function configForMode(
  config: LocalVoiceConfig,
  mode: LocalVoiceMode,
): LocalVoiceEndpointConfig {
  return mode === 'singing' ? config.singing : config.speech
}

/**
 * 合成并播放一段文字。同一时间只保留一个本地语音任务，
 * 新任务开始前会取消旧任务，避免多条回复叠在一起播放。
 */
export async function playLocalVoice(
  text: string,
  mode: LocalVoiceMode,
  config?: LocalVoiceConfig,
  agentId?: number | null,
): Promise<void> {
  const effectiveConfig = effectiveLocalVoiceConfig(agentId, config)
  const clean = cleanTextForVoice(text)
  if (!clean) throw new Error('没有可朗读的文字')
  if (!localVoiceAvailable()) {
    throw new Error('本地语音仅在桌面客户端可用')
  }
  const endpoint = configForMode(effectiveConfig, mode)
  if (!endpoint.endpoint.trim()) {
    throw new Error(
      mode === 'singing'
        ? '请先在设置 → 本地语音中填写唱歌服务地址'
        : '请先在设置 → 本地语音中填写语音服务地址',
    )
  }

  stopLocalVoice()
  const requestId = makeRequestId()
  activeRequestId = requestId
  const cacheKey = JSON.stringify([
    mode,
    clean,
    endpoint.endpoint,
    endpoint.protocol,
    endpoint.voice,
    endpoint.model,
    endpoint.style,
    endpoint.format,
  ])
  let cached = audioCache.get(cacheKey)
  if (!cached) {
    const result: LocalVoiceSynthesizeResponse =
      await window.localVoiceTools!.synthesize({
        requestId,
        mode,
        text: clean,
        config: endpoint,
      })
    if (activeRequestId !== requestId) return
    activeRequestId = ''
    if (!result.ok) throw new Error(result.error)
    const bytes = toBytes(result.data.audio)
    if (!bytes.byteLength) throw new Error('本地语音没有返回音频')
    cached = { bytes, mime: result.data.mime || 'audio/wav' }
    audioCache.set(cacheKey, cached)
    if (audioCache.size > 12) {
      const oldest = audioCache.keys().next().value
      if (oldest) audioCache.delete(oldest)
    }
  }
  if (activeRequestId !== requestId) return
  activeRequestId = ''

  const bytes = cached.bytes
  const audioBuffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(audioBuffer).set(bytes)
  const blob = new Blob([audioBuffer], {
    type: cached.mime,
  })
  activeObjectUrl = URL.createObjectURL(blob)
  const audio = new Audio(activeObjectUrl)
  activeAudio = audio
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      if (activeAudio === audio) {
        activeAudio = null
        URL.revokeObjectURL(activeObjectUrl)
        activeObjectUrl = ''
      }
      activePlaybackResolve = null
      resolve()
    }
    activePlaybackResolve = finish
    audio.addEventListener('ended', finish, { once: true })
    audio.addEventListener(
      'error',
      () => {
        finish()
        reject(new Error('音频播放失败'))
      },
      { once: true },
    )
    void audio.play().catch((error) => {
      finish()
      reject(error)
    })
  })
}

export function isSingingRequest(text: string): boolean {
  const value = text.trim()
  if (!value) return false
  return /(?:给我唱|替我唱|唱(?:首|一|个|段)歌|来(?:首|一)?歌|演唱(?:一|下)?|sing\s+(?:a|me)\s+(?:song|something))/i.test(
    value,
  )
}

/**
 * 对话完成后的自动播放入口。失败不会打断消息，只在控制台保留原因。
 * 普通回复朗读；用户明确要求唱歌且配置了歌声服务时改用歌声合成。
 */
export async function autoPlayAssistantReply(
  reply: string,
  userMessage = '',
  agentId?: number | null,
): Promise<void> {
  const config = effectiveLocalVoiceConfig(agentId)
  if (!config.enabled) return
  const wantsSong = config.autoSing && isSingingRequest(userMessage)
  if (wantsSong) {
    if (!config.singing.endpoint.trim()) return
  } else if (!config.autoSpeak || !config.speech.endpoint.trim()) {
    return
  }
  try {
    await playLocalVoice(reply, wantsSong ? 'singing' : 'speech', config)
  } catch (error) {
    console.warn('[local-voice] 自动播放失败:', error)
  }
}
