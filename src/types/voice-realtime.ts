export interface VoiceRealtimeStartOptions {
  apiBase: string
  token: string
  conversationId: string
  agentId?: number
}

export type VoiceRealtimeEvent =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'closed' }
  | { type: 'user-transcript'; text: string; final: boolean }
  | { type: 'assistant-transcript'; text: string; final: boolean }
  | { type: 'assistant-speaking'; active: boolean }
  | { type: 'audio'; pcm: string; sampleRate: number }

export interface VoiceRealtimeApi {
  start: (options: VoiceRealtimeStartOptions) => Promise<{ ok: boolean; error?: string }>
  stop: () => Promise<{ ok: boolean }>
  mute: () => Promise<{ ok: boolean }>
  unmute: () => Promise<{ ok: boolean }>
  cancel: () => Promise<{ ok: boolean }>
  sendAudio: (pcmBase64: string) => Promise<{ ok: boolean }>
  onEvent: (callback: (event: VoiceRealtimeEvent) => void) => () => void
}

declare global {
  interface Window {
    voiceRealtime?: VoiceRealtimeApi
  }
}

export {}
