import { useEffect, useRef, useState } from 'react'
import {
  buildVoiceCacheKey,
  forgetPersistedVoiceBarRecord,
  forgetVoiceAudio,
  getRememberedVoiceAudio,
  persistVoiceBarRecord,
  readPersistedVoiceBarRecord,
  resolveAudioUrl,
  splitForSpeech,
  synthesizeSpeechWithMeta,
  type VoiceBarRecord,
} from '@/services/voice-speech'
import { useVoiceCallDefaults } from '@/components/settings/useSettings'
import './VoiceReply.css'

let pauseCurrent: (() => void) | undefined
// 消息被服务端历史替换后组件会重挂载，已播放过的真实时长按正文记住。
const durationByKey = new Map<string, number>()
/**
 * 未播放过的语音还没有音频元数据，先按语速估算一个时长。
 * 真实时长只在播放前加载，避免为了显示秒数给每条历史消息都发起合成。
 */
export function estimateSpeechSeconds(text: string): number {
  const spoken = splitForSpeech(text, 220).join('')
  if (!spoken) return 1
  return Math.max(1, Math.round(Array.from(spoken).length / 4.2))
}

/**
 * 情绪词 → emoji 的显示层映射。
 *
 * 情绪本身由大模型在工具参数里决定，这里只负责「怎么显示」：
 * 缺 expression 时用它兜底出一个表情，语音条上拼一个小标记。
 * 不参与任何决策，映射不到的自由短词就只显示词本身。
 */
const EMOTION_EMOJI: Array<[string, string]> = [
  ['撒娇', '🥺'],
  ['委屈', '🥹'],
  ['开心', '😊'],
  ['兴奋', '✨'],
  ['温柔', '🌸'],
  ['平静', '😌'],
  ['害羞', '🙈'],
  ['得意', '😏'],
  ['亲昵', '💕'],
  ['难过', '😢'],
  ['生气', '😤'],
  ['惊讶', '😮'],
  ['俏皮', '😜'],
  ['期待', '🥰'],
  ['疲惫', '😪'],
  ['认真', '🧐'],
]

export function emotionEmoji(emotion?: string): string {
  const value = String(emotion ?? '').trim()
  if (!value) return ''
  return EMOTION_EMOJI.find(([word]) => value.includes(word))?.[1] ?? ''
}

type Props = {
  text: string
  speechKey?: string
  agentId?: number
  expanded: boolean
  onExpand: (open: boolean) => void
  /** 工具结果里记录的真实时长（秒），优先于估算 */
  initialSeconds?: number
  /** 模型决定的情绪（如撒娇/开心），语音条小标记 + 重播透传 */
  emotion?: string
  /** 情绪强度 0-1，重播时透传给后端保持同一演绎 */
  intensity?: number
  /** 模型给的表情，与 emotion 一致；缺时用 emotion 映射兜底 */
  expression?: string
  /** voice_bar 缓存字段：有 audio_url 时重播直接播它，不调合成、不受音色变更影响 */
  audioUrl?: string
  audioPath?: string
  voiceProfileVersion?: string
  cacheKey?: string
  cacheHit?: boolean
  /** 首次重播合成后拿到后端音频记录时回调（落本地记录之外也通知上层） */
  onCacheRecord?: (record: VoiceBarRecord) => void
}

export function VoiceReply({ text, speechKey, agentId, expanded, onExpand, initialSeconds, emotion, intensity, expression, audioUrl, audioPath, voiceProfileVersion, cacheKey, onCacheRecord }: Props) {
  /*
   * 设置页「声音」里的音色 / 语速：只有打开「应用到普通语音回复」、
   * 且这条还没有合成过（无 audio_url / cache_key）时才应用。
   * 已合成的旧条永远播原音频，换音色不影响旧条。
   */
  const defaults = useVoiceCallDefaults()
  const applyDefaults = defaults.applyToVoiceReply && !audioUrl && !cacheKey
  const appliedVoice = applyDefaults ? defaults.voice || undefined : undefined
  const appliedModelId = applyDefaults
    ? defaults.voiceModelId ?? undefined
    : undefined
  const appliedSpeed = applyDefaults ? defaults.speed : 1
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle')
  const [seconds, setSeconds] = useState(() => {
    const key = speechKey ?? text
    return initialSeconds ?? durationByKey.get(key) ?? estimateSpeechSeconds(text)
  })
  const toggle = useRef<() => void>(() => {})
  const player = useRef<HTMLAudioElement | null>(null)
  const expand = useRef(onExpand)
  expand.current = onExpand
  const cacheRecord = useRef(onCacheRecord)
  cacheRecord.current = onCacheRecord

  useEffect(() => {
    const key = speechKey ?? text
    // 缓存优先级：voice_bar.audio_url > 本地持久化记录 > 会话内已合成音频
    // > 带 cache_key/旧版本请求后端（命中返回同一文件）> 新合成。
    // 有缓存 URL 时整条就是一个音频文件，不切分、不带当前音色重新合成，
    // 音色变更因此不影响旧条（旧条播旧音频）。
    /*
     * 应用设置音色时只认「该音色+语速的缓存键」对应的记录：
     * 按别名命中的是旧音色音频，播它就等于开关没生效。
     * 未应用时保持原逻辑（别名 / cache_key 命中旧条直接播）。
     */
    const desiredCacheKey = applyDefaults
      ? buildVoiceCacheKey({
          agentId,
          text,
          emotion,
          intensity,
          voiceProfileVersion,
          voice: appliedVoice,
          voiceModelId: appliedModelId,
          speed: appliedSpeed,
        })
      : undefined
    const persisted = audioUrl
      ? undefined
      : applyDefaults
        ? readPersistedVoiceBarRecord(desiredCacheKey)
        : readPersistedVoiceBarRecord(key, cacheKey)
    const cachedRecord: VoiceBarRecord | undefined = audioUrl
      ? {
          audio_url: audioUrl,
          audio_path: audioPath,
          duration_seconds: initialSeconds,
          text,
          emotion,
          intensity,
          voice_profile_version: voiceProfileVersion,
          cache_key: cacheKey ?? buildVoiceCacheKey({ agentId, text, emotion, intensity, voiceProfileVersion }),
        }
      : persisted
    const cachedUrl = resolveAudioUrl(cachedRecord?.audio_url)
    const effectiveVersion = voiceProfileVersion ?? cachedRecord?.voice_profile_version
    const effectiveAudioPath = audioPath ?? cachedRecord?.audio_path
    // 语音条文本上限 600 字，整条一次合成才能与工具执行的 cache_key 对齐；
    // 超长兜底文本才切分（每段各自的 cache_key）。
    const chunks =
      cachedUrl || cacheKey || effectiveAudioPath ? [text] : splitForSpeech(text, 600)
    const chunkCacheKey = (part: number) =>
      chunks.length === 1 && (cacheKey ?? cachedRecord?.cache_key)
        ? (cacheKey ?? cachedRecord!.cache_key)
        : buildVoiceCacheKey({
            agentId,
            text: chunks[part],
            emotion,
            intensity,
            voiceProfileVersion: effectiveVersion,
            // 音色 / 语速纳入缓存键：换设置后生成新音频，不命中旧缓存。
            voice: appliedVoice,
            voiceModelId: appliedModelId,
            speed: appliedSpeed,
          })
    const controller = new AbortController()
    const { signal } = controller
    const cache = new Map<number, Promise<HTMLAudioElement | null>>()
    let index = 0
    let running = false
    let generation = 0
    setSeconds(initialSeconds ?? durationByKey.get(key) ?? estimateSpeechSeconds(text))
    setState('idle')

    function pause() {
      generation++
      running = false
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
      const partCacheKey = chunkCacheKey(part)
      const remembered = cachedUrl ? undefined : getRememberedVoiceAudio(partCacheKey)
      const request = (
        cachedUrl
          ? Promise.resolve(cachedUrl)
          : remembered
            ? Promise.resolve(remembered.url)
            : synthesizeSpeechWithMeta(chunks[part], {
                agentId,
                voice: appliedVoice,
                modelId: appliedModelId,
                speed: appliedSpeed,
                emotion,
                intensity,
                cacheKey: partCacheKey,
                voiceProfileVersion: effectiveVersion,
                audioPath: chunks.length === 1 ? effectiveAudioPath : undefined,
                remember: true,
              }, AbortSignal.any([signal, AbortSignal.timeout(45000)]))
                .then(result => {
                  if (signal.aborted) return null
                  // 历史条首次重播：后端回传 audio_url/audio_path 就落到本地
                  // 记录（+通知上层），之后刷新重播直接播缓存，不再合成。
                  const record: VoiceBarRecord = {
                    ...result.record,
                    text,
                    emotion: result.record.emotion ?? emotion,
                    intensity: result.record.intensity ?? intensity,
                  }
                  if (chunks.length === 1) {
                    // 应用设置音色时只按缓存键落记录，不覆盖别名指向的
                    // 旧音色记录（关掉开关后旧条仍播旧音频）。
                    persistVoiceBarRecord(applyDefaults ? '' : key, record)
                    cacheRecord.current?.(record)
                  }
                  if (chunks.length === 1 && record.duration_seconds) {
                    const total = Math.max(1, Math.ceil(record.duration_seconds))
                    durationByKey.set(key, total)
                    setSeconds(total)
                  }
                  return result.url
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
            forgetVoiceAudio(partCacheKey)
            // 缓存 URL 已失效：清掉本地记录，下次点击带 cache_key/旧版本
            // 请后端返回同一文件，而不是继续播一个坏链接。
            if (cachedUrl) forgetPersistedVoiceBarRecord(key, cacheKey)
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
        if (index + 1 < chunks.length) void load(index + 1)
      } catch {
        if (!signal.aborted && ticket === generation) fail()
      }
    }

    toggle.current = () => running ? pause() : void play()
    return () => {
      controller.abort()
      if (pauseCurrent === pause) pauseCurrent = undefined
      player.current?.pause()
      player.current = null
      // 音频 URL 由模块级缓存持有，卸载时只解绑事件，不回收，重挂载后可直接复用。
      for (const request of cache.values()) void request.then(audio => {
        if (!audio) return
        audio.onerror = audio.onended = audio.onloadedmetadata = audio.ontimeupdate = null
      })
    }
  }, [text, speechKey, agentId, initialSeconds, emotion, intensity, audioUrl, audioPath, voiceProfileVersion, cacheKey, applyDefaults, appliedVoice, appliedModelId, appliedSpeed])

  const active = state === 'playing' || state === 'loading'
  const action = active ? '暂停语音' : state === 'error' ? '重试播放' : '播放语音'
  const emotionLabel = String(emotion ?? '').trim().slice(0, 16)
  const emotionMark = expression?.trim() || emotionEmoji(emotionLabel)
  const emotionText = [emotionMark, emotionLabel].filter(Boolean).join(' ')
  return <div className="voice-reply" data-state={state}>
    <div className="voice-reply-line">
      <button type="button" className="voice-reply-play" onClick={() => toggle.current()} aria-label={action} title={action}>
        <svg className="voice-reply-wave" width="12" height="26" viewBox="0 0 18 26" aria-hidden="true">
          <path fill="currentColor" d="M0 13 3.5 9.5Q7 13 3.5 16.5Z" />
          <path stroke="currentColor" strokeWidth="2.6" fill="none" d="M6.5 6Q13 13 6.5 20M11 2Q21 13 11 24" />
        </svg>
        <span className="voice-reply-duration">{seconds}"</span>
      </button>
      {emotionText && (
        <span className="voice-reply-emotion" title={`情绪：${emotionLabel || emotionMark}`}>
          {emotionText}
        </span>
      )}
      <div className="voice-reply-actions">
        <button type="button" className="voice-reply-text" aria-expanded={expanded} onClick={() => onExpand(!expanded)}>{expanded ? '收起' : '转文字'}</button>
      </div>
    </div>
    {state === 'error' && <small role="status">语音未能播放，已显示原文</small>}
  </div>
}
