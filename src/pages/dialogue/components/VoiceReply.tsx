import { useEffect, useRef, useState } from 'react'
import { splitForSpeech, synthesizeSpeech } from '@/services/voice-speech'
import './VoiceReply.css'

// 仅新回复收尾时设置，不随历史消息存储。全窗口只允许一条回复发声。
// 用正文签名而不是消息 id：回复完成后服务端历史会替换本地消息，id 会变但正文不变。
export const pendingVoiceReply = { key: null as string | null }
let pauseCurrent: (() => void) | undefined
// 消息被服务端历史替换后组件会重挂载，已播放过的真实时长按正文记住。
const durationByKey = new Map<string, number>()
// 已合成的音频按「角色 + 正文」跨挂载复用，重挂载后重放不再请求合成接口。
const audioUrlBySpeech = new Map<string, Map<number, string>>()
const AUDIO_URL_CACHE_LIMIT = 20

function audioCacheKey(agentId: number | undefined, key: string) {
  return `${agentId ?? 0}::${key}`
}

function rememberAudioUrl(cacheKey: string, part: number, url: string) {
  let parts = audioUrlBySpeech.get(cacheKey)
  if (parts) audioUrlBySpeech.delete(cacheKey)
  else parts = new Map()
  parts.set(part, url)
  audioUrlBySpeech.set(cacheKey, parts)
  while (audioUrlBySpeech.size > AUDIO_URL_CACHE_LIMIT) {
    const oldestKey = audioUrlBySpeech.keys().next().value
    if (oldestKey === undefined) break
    const oldest = audioUrlBySpeech.get(oldestKey)
    audioUrlBySpeech.delete(oldestKey)
    oldest?.forEach(item => URL.revokeObjectURL(item))
  }
}

function forgetAudioUrl(cacheKey: string, part: number) {
  const parts = audioUrlBySpeech.get(cacheKey)
  const url = parts?.get(part)
  if (!parts || !url) return
  parts.delete(part)
  if (!parts.size) audioUrlBySpeech.delete(cacheKey)
  URL.revokeObjectURL(url)
}

/**
 * 未播放过的语音还没有音频元数据，先按语速估算一个时长。
 * 真实时长只在播放前加载，避免为了显示秒数给每条历史消息都发起合成。
 */
export function estimateSpeechSeconds(text: string): number {
  const spoken = splitForSpeech(text, 220).join('')
  if (!spoken) return 1
  return Math.max(1, Math.round(Array.from(spoken).length / 4.2))
}

type Props = {
  text: string
  speechKey?: string
  agentId?: number
  expanded: boolean
  onExpand: (open: boolean) => void
}

export function VoiceReply({ text, speechKey, agentId, expanded, onExpand }: Props) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle')
  const [seconds, setSeconds] = useState(() => {
    const key = speechKey ?? text
    return durationByKey.get(key) ?? estimateSpeechSeconds(text)
  })
  const toggle = useRef<() => void>(() => {})
  const player = useRef<HTMLAudioElement | null>(null)
  const expand = useRef(onExpand)
  expand.current = onExpand

  useEffect(() => {
    const key = speechKey ?? text
    const urlKey = audioCacheKey(agentId, key)
    const chunks = splitForSpeech(text, 220)
    const controller = new AbortController()
    const { signal } = controller
    const cache = new Map<number, Promise<HTMLAudioElement | null>>()
    let index = 0
    let running = false
    let generation = 0
    setSeconds(durationByKey.get(key) ?? estimateSpeechSeconds(text))
    setState('idle')

    function pause() {
      generation++
      running = false
      if (pendingVoiceReply.key === key) pendingVoiceReply.key = null
      player.current?.pause()
      setState('paused')
      if (pauseCurrent === pause) pauseCurrent = undefined
    }

    function fail() {
      pause()
      setState('error')
      expand.current(true)
    }

    const durations = new Map<number, number>()
    function load(part: number) {
      const existing = cache.get(part)
      if (existing) return existing
      const cachedUrl = audioUrlBySpeech.get(urlKey)?.get(part)
      const request = (
        cachedUrl
          ? Promise.resolve(cachedUrl)
          : synthesizeSpeech(chunks[part], { agentId, speed: 1 },
              AbortSignal.any([signal, AbortSignal.timeout(45000)]))
              .then(url => {
                if (signal.aborted) {
                  URL.revokeObjectURL(url)
                  return null
                }
                rememberAudioUrl(urlKey, part, url)
                return url
              })
      )
        .then(url => {
          if (!url) return null
          const audio = new Audio()
          audio.onloadedmetadata = () => {
            if (signal.aborted || !Number.isFinite(audio.duration)) return
            durations.set(part, audio.duration)
            if (durations.size === chunks.length) {
              const total = Math.max(1, Math.ceil([...durations.values()].reduce((a, b) => a + b, 0)))
              durationByKey.set(key, total)
              setSeconds(total)
            }
          }
          audio.onerror = () => {
            cache.delete(part)
            forgetAudioUrl(urlKey, part)
            if (!signal.aborted && part === index && running) fail()
          }
          audio.onended = () => {
            if (!running || signal.aborted || part !== index) return
            audio.currentTime = 0
            if (++index < chunks.length) void play()
            else {
              index = 0
              pause()
              setState('idle')
            }
          }
          audio.preload = 'auto'
          audio.src = url
          return audio
        }).catch(() => {
          cache.delete(part)
          return null
        })
      cache.set(part, request)
      return request
    }

    async function play() {
      if (pauseCurrent !== pause) pauseCurrent?.()
      pauseCurrent = pause
      running = true
      const ticket = ++generation
      setState('loading')
      try {
        if (!chunks.length || typeof Audio === 'undefined') return fail()
        const audio = await load(index)
        if (signal.aborted || ticket !== generation) return
        if (!audio) return fail()
        player.current = audio
        await audio.play()
        if (signal.aborted || ticket !== generation) return
        setState('playing')
        if (pendingVoiceReply.key === key) pendingVoiceReply.key = null
        if (index + 1 < chunks.length) void load(index + 1)
      } catch {
        if (!signal.aborted && ticket === generation) fail()
      }
    }

    toggle.current = () => running ? pause() : void play()
    // 延迟到本次提交后再消费，避免 StrictMode 首次挂载清理取消唯一一次播放。
    queueMicrotask(() => {
      if (signal.aborted || pendingVoiceReply.key !== key) return
      void play()
    })
    return () => {
      controller.abort()
      if (pauseCurrent === pause) pauseCurrent = undefined
      player.current?.pause()
      player.current = null
      // 音频 URL 由模块级缓存持有，卸载时只解绑事件，不回收，重挂载后可直接复用。
      for (const request of cache.values()) void request.then(audio => {
        if (!audio) return
        audio.onerror = audio.onended = audio.onloadedmetadata = null
      })
    }
  }, [text, speechKey, agentId])

  const active = state === 'playing' || state === 'loading'
  const action = active ? '暂停语音' : state === 'error' ? '重试播放' : '播放语音'
  return <div className="voice-reply" data-state={state}>
    <div className="voice-reply-line">
      <button type="button" className="voice-reply-play" onClick={() => toggle.current()} aria-label={action} title={action}>
        <svg className="voice-reply-wave" width="12" height="26" viewBox="0 0 18 26" aria-hidden="true">
          <path fill="currentColor" d="M0 13 3.5 9.5Q7 13 3.5 16.5Z" />
          <path stroke="currentColor" strokeWidth="2.6" fill="none" d="M6.5 6Q13 13 6.5 20M11 2Q21 13 11 24" />
        </svg>
        <span className="voice-reply-duration">{seconds}"</span>
      </button>
      <div className="voice-reply-actions">
        <button type="button" className="voice-reply-text" aria-expanded={expanded} onClick={() => onExpand(!expanded)}>{expanded ? '收起' : '转文字'}</button>
      </div>
    </div>
    {state === 'error' && <small role="status">语音未能播放，已显示原文</small>}
  </div>
}
