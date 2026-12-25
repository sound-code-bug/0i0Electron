import { useCallback, useEffect, useRef, useState } from 'react'
import { getClientToken } from '@/services/api'
import { clientFetch } from '@/services/api'
import { resolveApiBaseURL } from '@/utils/request'
import type { VoiceRealtimeEvent } from '@/types/voice-realtime'
import { getDialogueToolDefs } from '@/services/dialogue-toolset'

const INPUT_RATE = 16000
const FRAME_SAMPLES = 320

function floatTo16BitPcm(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; i += 1) {
    const next = Math.max(-1, Math.min(1, input[i] ?? 0))
    out[i] = next < 0 ? next * 0x8000 : next * 0x7fff
  }
  return out
}

function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input
  const ratio = fromRate / toRate
  const length = Math.max(1, Math.round(input.length / ratio))
  const out = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio
    const index = Math.floor(position)
    const fraction = position - index
    const a = input[index] ?? 0
    const b = input[index + 1] ?? a
    out[i] = a + (b - a) * fraction
  }
  return out
}

function microphoneErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError') {
    return '麦克风权限被拒绝，请在系统设置里允许本应用使用麦克风'
  }
  if (name === 'NotFoundError') {
    return '没有找到可用的麦克风设备'
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return '麦克风无法读取，可能正被其他程序占用或蓝牙耳麦正在切换'
  }
  if (name === 'OverconstrainedError') {
    return '麦克风不支持所需的音频参数'
  }
  return (
    '无法打开麦克风：' +
    (error instanceof Error ? error.message : String(error))
  )
}

function normalizePlaybackSpeed(value: number): number {
  return Math.min(2, Math.max(0.5, Number.isFinite(value) ? value : 1))
}

function sanitizeSeedToolSchema(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeSeedToolSchema)
  }
  if (!value || typeof value !== 'object') return value
  const output: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (
      key === 'enum' &&
      Array.isArray(entry) &&
      entry.some((item) => typeof item !== 'string')
    ) {
      // Seed Realtime 的 Go schema 只接受字符串 enum，数字约束改由 description 表达。
      continue
    }
    output[key] = sanitizeSeedToolSchema(entry)
  }
  return output
}

function toSeedToolDefinitions(definitions: unknown[]): unknown[] {
  const result: unknown[] = []
  for (const definition of definitions) {
    if (!definition || typeof definition !== 'object') continue
    const item = definition as {
      description?: unknown
      function?: {
        description?: unknown
        name?: unknown
        parameters?: unknown
      }
      name?: unknown
      parameters?: unknown
      type?: unknown
    }
    const fn = item.function && typeof item.function === 'object'
      ? item.function
      : item
    const name = String(fn.name ?? '').trim()
    if (!name || name === 'set_realtime_speech_speed') continue
    const parameters =
      fn.parameters && typeof fn.parameters === 'object'
        ? fn.parameters
        : { type: 'object', properties: {} }
    result.push({
      type: 'function',
      name,
      description: String(fn.description ?? ''),
      parameters: sanitizeSeedToolSchema(parameters),
    })
  }
  return result
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function useRealtimeVoiceCall(options: {
  conversationId: string
  agentId?: string
  speakerOn: boolean
  speed: number
  onClientToolCall?: (call: {
    callId: string
    name: string
    arguments: string
  }) => void
}) {
  const [active, setActive] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState('')
  const [assistantSpeaking, setAssistantSpeaking] = useState(false)
  const [userTranscript, setUserTranscript] = useState('')
  const speakerOnRef = useRef(options.speakerOn)
  speakerOnRef.current = options.speakerOn
  const manualSpeedRef = useRef(normalizePlaybackSpeed(options.speed))
  const playbackSpeedRef = useRef(manualSpeedRef.current)
  const clientToolHandlerRef = useRef(options.onClientToolCall)
  clientToolHandlerRef.current = options.onClientToolCall
  const captureRef = useRef<{ stop: () => void } | null>(null)
  const playContextRef = useRef<AudioContext | null>(null)
  const playTimeRef = useRef(0)
  const userTextRef = useRef('')
  const assistantTextRef = useRef('')

  useEffect(() => {
    const next = normalizePlaybackSpeed(options.speed)
    if (Math.abs(next - manualSpeedRef.current) < 0.001) return
    manualSpeedRef.current = next
    playbackSpeedRef.current = next
  }, [options.speed])

  const stopPlayback = useCallback(() => {
    playTimeRef.current = 0
    void playContextRef.current?.close().catch(() => {})
    playContextRef.current = null
  }, [])

  const playPcm = useCallback((base64: string, rate: number) => {
    if (!speakerOnRef.current) return
    const bytes = base64ToBytes(base64)
    if (bytes.byteLength < 2) return
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return
    if (!playContextRef.current || playContextRef.current.sampleRate !== rate) {
      void playContextRef.current?.close().catch(() => {})
      playContextRef.current = new AudioCtor({ sampleRate: rate })
      playTimeRef.current = 0
    }
    const context = playContextRef.current
    const buffer = context.createBuffer(1, samples.length, rate)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i += 1) {
      channel[i] = (samples[i] ?? 0) / 0x8000
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = playbackSpeedRef.current
    source.connect(context.destination)
    const startAt = Math.max(context.currentTime, playTimeRef.current)
    source.start(startAt)
    playTimeRef.current =
      startAt + buffer.duration / playbackSpeedRef.current
  }, [])

  const persistTurn = useCallback(
    (role: 'user' | 'assistant', content: string) => {
      const text = content.trim()
      if (!text || !options.conversationId) return
      void clientFetch(`${resolveApiBaseURL()}/client/voice/realtime/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversation_uuid: options.conversationId,
          role,
          content: text,
        }),
      }).catch(() => {})
    },
    [options.conversationId],
  )

  const stopCapture = useCallback(() => {
    captureRef.current?.stop()
    captureRef.current = null
  }, [])

  const startCapture = useCallback(async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前环境没有录音能力')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    })
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) throw new Error('当前环境不支持音频采集')
    const context = new AudioCtor()
    await context.resume().catch(() => {})
    const source = context.createMediaStreamSource(stream)
    const processor = context.createScriptProcessor(2048, 1, 1)
    let pending = new Float32Array(0)
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0)
      const resampled = resample(input, context.sampleRate, INPUT_RATE)
      const merged = new Float32Array(pending.length + resampled.length)
      merged.set(pending)
      merged.set(resampled, pending.length)
      let offset = 0
      while (offset + FRAME_SAMPLES <= merged.length) {
        const frame = merged.subarray(offset, offset + FRAME_SAMPLES)
        const pcm = floatTo16BitPcm(frame)
        void window.voiceRealtime?.sendAudio(
          bytesToBase64(new Uint8Array(pcm.buffer)),
        )
        offset += FRAME_SAMPLES
      }
      pending = merged.slice(offset)
    }
    source.connect(processor)
    const mute = context.createGain()
    mute.gain.value = 0
    processor.connect(mute)
    mute.connect(context.destination)
    captureRef.current = {
      stop: () => {
        try {
          processor.disconnect()
          source.disconnect()
        } catch {
          // ignore
        }
        stream.getTracks().forEach((track) => track.stop())
        void context.close().catch(() => {})
      },
    }
    return stream
  }, [])

  const stop = useCallback(async () => {
    stopCapture()
    stopPlayback()
    await window.voiceRealtime?.stop()
    setActive(false)
    setConnecting(false)
    setAssistantSpeaking(false)
  }, [stopCapture, stopPlayback])

  const start = useCallback(async (): Promise<{
    ok: boolean
    error?: string
    fallback?: boolean
    stream?: MediaStream | null
  }> => {
    const token = getClientToken()
    if (!token || !window.voiceRealtime) {
      return { ok: false, error: '实时通话不可用' }
    }
    setConnecting(true)
    setError('')
    const agentId = Number(options.agentId) || undefined
    const tools = toSeedToolDefinitions(
      getDialogueToolDefs(agentId, options.conversationId),
    )
    const result = await window.voiceRealtime.start({
      apiBase: resolveApiBaseURL(),
      token,
      conversationId: options.conversationId,
      agentId,
      tools,
    })
    if (!result.ok) {
      setConnecting(false)
      if (!result.fallback) {
        setError(result.error || '实时通话连接失败')
      }
      return result
    }
    try {
      const stream = await startCapture()
      setActive(true)
      setConnecting(false)
      return { ok: true, stream }
    } catch (error) {
      await window.voiceRealtime.stop()
      setConnecting(false)
      const message = microphoneErrorMessage(error)
      setError(message)
      return { ok: false, error: message }
    }
  }, [options.agentId, options.conversationId, startCapture])

  useEffect(() => {
    return window.voiceRealtime?.onEvent((event: VoiceRealtimeEvent) => {
      if (event.type === 'error') {
        setError(event.message)
        setConnecting(false)
        return
      }
      if (event.type === 'closed') {
        setActive(false)
        setAssistantSpeaking(false)
        return
      }
      if (event.type === 'turn-started') {
        playbackSpeedRef.current = manualSpeedRef.current
        return
      }
      if (event.type === 'playback-speed') {
        playbackSpeedRef.current = normalizePlaybackSpeed(event.speed)
        return
      }
      if (event.type === 'client-tool-call') {
        clientToolHandlerRef.current?.({
          callId: event.callId,
          name: event.name,
          arguments: event.arguments,
        })
        return
      }
      if (event.type === 'interrupted') {
        stopPlayback()
        setAssistantSpeaking(false)
        return
      }
      if (event.type === 'assistant-speaking') {
        setAssistantSpeaking(event.active)
        if (event.active) {
          assistantTextRef.current = ''
        } else if (assistantTextRef.current.trim()) {
          persistTurn('assistant', assistantTextRef.current)
          assistantTextRef.current = ''
        }
        return
      }
      if (event.type === 'user-transcript') {
        if (!event.text) {
          setUserTranscript('')
        } else if (event.final) {
          setUserTranscript(event.text)
        } else {
          setUserTranscript((current) =>
            event.text.startsWith(current) ? event.text : `${current}${event.text}`,
          )
        }
        if (event.final && event.text.trim()) {
          persistTurn('user', event.text)
          userTextRef.current = ''
        }
        return
      }
      if (event.type === 'assistant-transcript') {
        if (event.final) {
          assistantTextRef.current = event.text || assistantTextRef.current
        } else {
          assistantTextRef.current += event.text
        }
        return
      }
      if (event.type === 'audio') {
        playPcm(event.pcm, event.sampleRate)
      }
    })
  }, [persistTurn, playPcm, stopPlayback])

  useEffect(() => () => {
    void stop()
  }, [stop])

  return {
    active,
    connecting,
    error,
    assistantSpeaking,
    userTranscript,
    start,
    stop,
    mute: () => window.voiceRealtime?.mute(),
    unmute: () => window.voiceRealtime?.unmute(),
    cancel: () => {
      stopPlayback()
      void window.voiceRealtime?.cancel()
    },
  }
}
