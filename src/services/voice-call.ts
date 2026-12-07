/**
 * 语音通话的底层能力：连续听写 + 可以随时打断的朗读。
 *
 * 为什么不复用输入框那套 `useSpeechInput`：那个是为「点一下说一句、填进输入框」
 * 设计的，一次识别完就停。通话要的是一直听着、说完一句立刻上屏、然后接着听，
 * 并且中途可能被模型的声音或用户自己打断，语义完全不同。混在一起会让两边
 * 都变得难改。
 */

interface SpeechRecognitionAlternative {
  transcript: string
  confidence?: number
}

interface SpeechRecognitionResult {
  0: SpeechRecognitionAlternative
  isFinal: boolean
}

interface SpeechRecognitionEvent {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResult>
}

interface SpeechRecognitionErrorEvent {
  error?: string
}

interface SpeechRecognitionInstance {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionInstance
}

interface SpeechWindow {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

function getSpeechRecognition(): SpeechRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const speechWindow = window as unknown as SpeechWindow
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
}

/**
 * 语音识别是否「真的能用」。
 *
 * 光看构造函数存在不够：Electron 打包的 Chromium 不带 Google 的语音服务密钥，
 * `webkitSpeechRecognition` 对象是有的，真跑起来必然报 network / not-allowed，
 * 然后一声不响地结束。之前用户看到的就是「开了麦克风、过一会自己关了，
 * 而且模型什么都没收到」。
 *
 * 这里用 UA 粗判：Electron 里视为不可用，让界面直接引导用户改用文字输入，
 * 而不是让他对着一个永远听不见的麦克风说话。
 */
export function isSpeechRecognitionUsable(): boolean {
  if (!getSpeechRecognition()) return false
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  // Electron 的 UA 里带 Electron/ 标记。
  if (/Electron\//i.test(ua)) return false
  return true
}

export interface ContinuousListeningOptions {
  /** 识别出一段完整的话时回调（句末停顿后触发）。 */
  onFinal: (text: string) => void
  /** 实时中间结果，用于在界面上显示「正在说什么」。 */
  onInterim?: (text: string) => void
  /** 识别不可恢复地中断（权限被拒、没有麦克风等）。 */
  onError?: (reason: string) => void
  lang?: string
}

export interface ContinuousListening {
  stop: () => void
  /** 暂停收音但保留实例，用于模型说话时避免把自己的声音录进去。 */
  pause: () => void
  resume: () => void
}

/**
 * 开始连续听写。
 *
 * 浏览器的 `continuous = true` 并不真的永远运行：静默一段时间或系统轮换识别会话
 * 后会自动 `end`。所以在 onend 里按需重启，直到调用方 stop。这里用 `wantRunning`
 * 标记区分「自动结束要重启」和「用户主动停止不要再启动」。
 */
export function startContinuousListening(
  options: ContinuousListeningOptions,
): ContinuousListening | null {
  const Ctor = getSpeechRecognition()
  if (!Ctor) return null

  let recognition: SpeechRecognitionInstance | null = null
  let wantRunning = true
  let paused = false

  const create = () => {
    const instance = new Ctor()
    instance.lang = options.lang ?? 'zh-CN'
    instance.interimResults = true
    instance.continuous = true
    instance.maxAlternatives = 1

    instance.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) {
          const trimmed = text.trim()
          if (trimmed) options.onFinal(trimmed)
        } else {
          interim += text
        }
      }
      options.onInterim?.(interim.trim())
    }

    instance.onerror = (event) => {
      const reason = event?.error ?? 'unknown'
      /*
       * 只有「真的用不了」才算致命错误。
       *
       * 之前除了 no-speech / aborted 之外一律当成故障：于是网络抖一下、
       * 服务端短暂 503、甚至静默几秒后的 network 波动，都会把麦克风永久
       * 关掉——用户看到的就是「开着开着自动关闭」。
       *
       * 现在把可恢复的错误按「结束这一次识别会话」处理，交给 onend 的
       * 自动重启逻辑接上；只有权限被拒、没有设备这类环境性问题才真正停止。
       */
      const fatal = new Set([
        'not-allowed',
        'service-not-allowed',
        'audio-capture',
        'language-not-supported',
      ])
      if (!fatal.has(reason)) {
        // 非致命：保持 wantRunning，让 onend 决定是否重启。
        return
      }
      wantRunning = false
      options.onError?.(reason)
    }

    instance.onend = () => {
      if (!wantRunning || paused) return
      // 浏览器自动结束了识别会话：稍等再拉起来，避免过于频繁地重建。
      window.setTimeout(() => {
        if (!wantRunning || paused) return
        try {
          instance.start()
        } catch {
          /*
           * 实例已经被上一轮识别彻底关闭时，再 start() 会抛
           * InvalidStateError。这时必须换一个全新的实例——之前的实现把
           * 新建的实例赋给外层 recognition，但 onresult/onerror/onend
           * 里闭包捕获的仍是旧 instance，于是恢复后事件全部丢失，
           * 表现就是「麦克风看着开着、其实什么都没在听」。
           * 这里统一走 create() 换实例，并把引用换掉。
           */
          try {
            const fresh = create()
            fresh.start()
            recognition = fresh
          } catch {
            wantRunning = false
          }
        }
      }, 350)
    }

    return instance
  }

  try {
    recognition = create()
    recognition.start()
  } catch {
    return null
  }

  return {
    stop: () => {
      wantRunning = false
      try {
        recognition?.abort()
      } catch {
        // ignore
      }
      recognition = null
    },
    pause: () => {
      paused = true
      try {
        recognition?.stop()
      } catch {
        // ignore
      }
    },
    resume: () => {
      if (!wantRunning) return
      paused = false
      try {
        recognition?.start()
      } catch {
        try {
          const fresh = create()
          fresh.start()
          recognition = fresh
        } catch {
          // ignore
        }
      }
    },
  }
}

/**
 * 朗读一段文本，返回可在中途打断的控制句柄。
 *
 * 语音通话里模型的话经常说一半就被用户打断，所以必须能 pause/stop，
 * 而不是像工具那样「播完为止」。音频地址由调用方传入（后端 TTS 返回的 blob URL）。
 */
export interface SpeechPlayback {
  /** 播放结束或被打断时 resolve。 */
  done: Promise<void>
  stop: () => void
}

export function playSpeechUrl(url: string, playbackRate = 1): SpeechPlayback {
  const audio = new Audio(url)
  const rate = Math.max(0.5, Math.min(2, playbackRate))
  audio.preservesPitch = true
  audio.playbackRate = rate
  audio.defaultPlaybackRate = rate
  let settled = false
  let resolveDone: () => void = () => {}

  const done = new Promise<void>((resolve) => {
    resolveDone = () => {
      if (settled) return
      settled = true
      resolve()
    }
  })

  const cleanup = () => {
    audio.onended = null
    audio.onerror = null
  }

  audio.onended = () => {
    cleanup()
    resolveDone()
  }
  audio.onerror = () => {
    cleanup()
    resolveDone()
  }

  void audio.play().catch(() => {
    cleanup()
    resolveDone()
  })

  return {
    done,
    stop: () => {
      cleanup()
      try {
        audio.pause()
      } catch {
        // ignore
      }
      resolveDone()
    },
  }
}
