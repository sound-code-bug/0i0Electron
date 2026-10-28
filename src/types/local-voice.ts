/** 本地语音/歌声服务协议。所有请求都由 Electron 主进程发出。 */
export type LocalVoiceProtocol = 'openai' | 'gpt-sovits' | 'generic'

export type LocalVoiceMode = 'speech' | 'singing'

export interface LocalVoiceEndpointConfig {
  /** 本地服务地址，例如 http://127.0.0.1:9880 */
  endpoint: string
  protocol: LocalVoiceProtocol
  /** 服务提供的音色 ID；通用歌声服务可使用歌手/角色 ID */
  voice: string
  /** OpenAI 兼容接口的模型名 */
  model: string
  /** GPT-SoVITS 等服务需要的参考音频路径 */
  refAudioPath: string
  /** GPT-SoVITS 参考音频对应的文本 */
  promptText: string
  /** 歌声风格，会以 style 字段发送给通用唱歌服务 */
  style: string
  /** wav / mp3 / ogg 等 */
  format: string
}

export interface LocalVoicePreferences {
  /** 本地语音总开关 */
  enabled: boolean
  /** AI 文字回复完成后自动朗读 */
  autoSpeak: boolean
  /** 用户明确要求唱歌时，优先调用歌声接口 */
  autoSing: boolean
  /** 用微信式语音气泡显示回复，文字按需展开 */
  voiceBubble: boolean
  speech: LocalVoiceEndpointConfig
  singing: LocalVoiceEndpointConfig
}

export interface LocalVoiceConfig extends LocalVoicePreferences {
  /** 按 Agent ID 保存的本地覆盖；不会同步到线上账号。 */
  agentProfiles: Record<string, LocalVoicePreferences>
}

export interface LocalVoiceSynthesizeRequest {
  requestId: string
  mode: LocalVoiceMode
  text: string
  config: LocalVoiceEndpointConfig
}

export interface LocalVoiceSynthesizeResult {
  ok: true
  data: {
    audio: Uint8Array
    mime: string
    format: string
  }
}

export interface LocalVoiceSynthesizeError {
  ok: false
  error: string
}

export type LocalVoiceSynthesizeResponse =
  | LocalVoiceSynthesizeResult
  | LocalVoiceSynthesizeError

export interface LocalVoiceToolsApi {
  synthesize(
    request: LocalVoiceSynthesizeRequest,
  ): Promise<LocalVoiceSynthesizeResponse>
  cancel(requestId: string): Promise<{ ok: boolean }>
  discover(): Promise<LocalVoiceDiscoverResponse>
}

export interface LocalVoiceDiscoveredService {
  endpoint: string
  protocol: LocalVoiceProtocol
  probe: string
}

export type LocalVoiceDiscoverResponse =
  | {
      ok: true
      data: {
        services: LocalVoiceDiscoveredService[]
      }
    }
  | {
      ok: false
      error: string
    }

/** 随聊天请求上报的最小客户端事实，不包含本地地址或凭据。 */
export interface ClientRuntimeContext {
  name: '0i0'
  kind: 'electron' | 'web'
  platform: string
  capabilities: {
    desktop_tools: boolean
    browser_tools: boolean
    terminal: boolean
    local_speech: boolean
    speech_autoplay: boolean
    voice_bubble: boolean
    local_singing: boolean
  }
}
