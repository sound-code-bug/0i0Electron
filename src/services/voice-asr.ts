import { clientFetch } from "@/services/api"
import { resolveApiBaseURL } from "@/utils/request"

/**
 * 后端语音识别（支持 DeepSeek 与 Grok STT）。
 *
 * 不用 Web Speech API：Electron 打包的 Chromium 没有 Google 语音服务密钥，
 * `webkitSpeechRecognition` 对象存在但一调用就失败，表现为「开了麦克风过一会
 * 自己关掉，而且模型什么都没收到」。改成浏览器采集 PCM + 后端转写，走项目
 * 自己配置的 ASR 模型，行为可控、错误也能看见。
 *
 * 采集用 AudioContext 而不是 MediaRecorder：后者吐出的是 webm/opus 压缩流，
 * 要交给只认 WAV 的接口必须先解码，而 MediaRecorder 实例在 stop 之后不能复用。
 * 直接拿 Float32 PCM 既省掉解码，也能按音量做停顿时切段。
 */

export interface TranscribeResult {
  text: string
  duration_ms: number
  request_id: string
}

/** 统一重采样为 16kHz 单声道 WAV，兼容当前已接入的语音识别供应商。 */
const TARGET_SAMPLE_RATE = 16_000

/**
 * 判定「开始说话」的音量阈值（均方根）。
 *
 * 固定阈值在不同麦克风上表现差很多：笔记本内置麦正常说话 RMS 常在 0.02~0.08，
 * 但开了系统降噪、或麦克风灵敏度低时会掉到 0.008 以下，固定 0.012 就成了
 * 「怎么说话都不触发」。所以再叠一个相对判断：超过环境底噪若干倍也算说话。
 */
const SPEECH_RMS_THRESHOLD = 0.006
/** 相对底噪的倍数：比安静时明显更响，就算开口了。 */
const SPEECH_RMS_RATIO = 2.6
/** 说完后静音多久算一句结束。太短会切断句子，太长会让等待变慢。 */
/**
 * 说完后静音多久算一句结束。
 *
 * 通话场景对延迟敏感：这段等待会直接叠加到「说完 → 字幕上屏」的时间上。
 * 500ms 仍能覆盖大多数中文句内停顿（「我看了下……那个文件」这类），
 * 但比 700ms 少等 200ms；配合上传阶段的「识别中…」即时反馈，
 * 用户不会再在静音后经历一段毫无提示的空白。
 */
const SILENCE_HOLD_MS = 320
/** 一段至少要说这么久，避免咳嗽、敲键盘被当成一句话上传。 */
const MIN_SPEECH_MS = 400
/** 单段上限压到 25 秒，避免长片段上传失败后整段重试。 */
const MAX_SEGMENT_MS = 25_000

/**
 * AudioContext 在独立窗口里经常一创建就是 suspended。
 * resume 一次不够：系统权限框、窗口刚显示时都可能让它再次挂起。
 * 这里一直盯着 state，并在焦点/点击时再拉起来，直到真正 running。
 */
function keepAudioContextRunning(context: AudioContext): () => void {
  let disposed = false
  const resume = () => {
    if (disposed || context.state === "closed") return
    if (context.state === "suspended") {
      void context.resume().catch(() => {})
    }
  }
  resume()
  context.addEventListener("statechange", resume)
  window.addEventListener("focus", resume)
  window.addEventListener("pointerdown", resume, true)
  return () => {
    disposed = true
    context.removeEventListener("statechange", resume)
    window.removeEventListener("focus", resume)
    window.removeEventListener("pointerdown", resume, true)
  }
}

/**
 * 把任意采样率的 Float32 PCM 重采样到 16kHz。
 *
 * 用 OfflineAudioContext 而不是手写线性插值：浏览器自带的降采样带抗混叠，
 * 手写插值在 48k → 16k 这种三倍降采样会产生明显失真，识别率会掉。
 */
async function resampleTo16k(
  input: Float32Array,
  sourceRate: number,
): Promise<Float32Array> {
  if (sourceRate === TARGET_SAMPLE_RATE) return input
  const length = Math.max(
    1,
    Math.ceil((input.length * TARGET_SAMPLE_RATE) / sourceRate),
  )
  const OfflineCtor =
    window.OfflineAudioContext ??
    (
      window as unknown as {
        webkitOfflineAudioContext?: typeof OfflineAudioContext
      }
    ).webkitOfflineAudioContext
  if (!OfflineCtor) return input
  try {
    const context = new OfflineCtor(1, length, TARGET_SAMPLE_RATE)
    const buffer = context.createBuffer(1, input.length, sourceRate)
    // copyToChannel 的类型要求底层是可确定的 ArrayBuffer：
    // getChannelData 返回的是 ArrayBufferLike，这里复制一份再传入。
    buffer.copyToChannel(new Float32Array(input), 0)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start()
    const rendered = await context.startRendering()
    return rendered.getChannelData(0)
  } catch {
    return input
  }
}

/** 把 Float32 PCM 打包成 16 位单声道 WAV。 */
function encodeWav(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE,
): Blob {
  const dataSize = samples.length * 2
  const out = new ArrayBuffer(44 + dataSize)
  const view = new DataView(out)

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i))
    }
  }

  writeAscii(0, "RIFF")
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(8, "WAVE")
  writeAscii(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(36, "data")
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < samples.length; i += 1) {
    // 限幅后再转 int16，避免音量过大时硬削波产生爆音。
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true,
    )
    offset += 2
  }
  return new Blob([out], { type: "audio/wav" })
}

function mergeFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const merged = new Float32Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

function rmsOf(data: Float32Array): number {
  let sum = 0
  for (let i = 0; i < data.length; i += 1) {
    sum += data[i] * data[i]
  }
  return Math.sqrt(sum / Math.max(1, data.length))
}

export interface BackendListening {
  stop: () => void
  pause: () => void
  resume: () => void
}

export interface BackendListeningOptions {
  /** 当前通话角色，用于使用角色在后台配置的 STT 模型。 */
  agentId?: number
  onFinal: (text: string) => void
  onLevel?: (level: number) => void
  onError?: (reason: string) => void
  /**
   * 识别状态变化：切好一段开始送后端时 true，识别结束（含空结果）时 false。
   *
   * 用于把界面上的「正在听…」立刻换成「识别中…」。静音到出字之间往往有
   * 一两秒，没有任何反馈最容易被感知成「卡住了」。
   */
  onRecognizing?: (active: boolean) => void
  /** 多人对话时避免把角色外放的声音录进去，默认 true。 */
  echoCancellation?: boolean
  /**
   * 把已经打开的麦克风流交给外部复用（波形绘制）。
   *
   * Windows 上同一页面并发两路 getUserMedia 很常见地只给第一路数据，
   * 第二路音轨是「活的但没有声音」。之前波形自己再开一路，结果波形和
   * 识别同时抢设备，两边都拿到近乎静音的输入——表现就是「说话没反应」。
   * 现在只开一路，波形复用同一路流。
   */
  onStream?: (stream: MediaStream) => void
}

/**
 * 持续采集麦克风，按停顿切句并送后端识别。
 *
 * 循环：一直采 PCM → 检测到说话就开始累积 → 静音超过 1.1 秒（或说满 25 秒）
 * 切段 → 重采样成 16k → 上传 → 拿到文字回调 → 继续。
 * 上传期间不再累积新段，避免两段 PCM 混在一起；代价是上传那几百毫秒内
 * 说出的内容会丢，这也是通话场景里可以接受的取舍。
 */
export function startBackendListening(
  options: BackendListeningOptions,
): BackendListening | null {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) {
    options.onError?.("当前环境没有录音能力")
    return null
  }

  let stopped = false
  let paused = false
  /** 正在上传：这段时间不再累积 PCM。 */
  let uploading = false

  let stream: MediaStream | null = null
  let audioContext: AudioContext | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let analyser: AnalyserNode | null = null
  let recorder: MediaRecorder | null = null
  let releaseAudioContext: (() => void) | null = null

  /** 正在采集的一段 PCM（用 AnalyserNode 定时采样）。 */
  let levelBuffer: Float32Array | null = null
  let tickTimer: number | null = null
  let speaking = false
  let speechStartedAt = 0
  let silenceSince = 0
  /** 环境底噪的滑动估计：静音时慢慢跟，说话时不动。 */
  let noiseFloor = 0.002

  const cleanup = () => {
    if (tickTimer !== null) window.clearInterval(tickTimer)
    tickTimer = null
    if (recorder) {
      try {
        recorder.ondataavailable = null
        if (recorder.state !== "inactive") recorder.stop()
      } catch {
        // ignore
      }
    }
    recorder = null
    try {
      analyser?.disconnect()
      source?.disconnect()
    } catch {
      // ignore
    }
    analyser = null
    source = null
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    releaseAudioContext?.()
    releaseAudioContext = null
    void audioContext?.close().catch(() => {})
    audioContext = null
  }

  /**
   * 上传一段录音并切回文字。
   *
   * 收到的是 MediaRecorder 吐出的 webm/opus 压缩流，必须先用
   * decodeAudioData 解成 PCM，再重采样成 16k WAV——直接把 webm 的字节
   * 套上 WAV 头会得到损坏文件，服务端只会返回空文本。
   */
  const uploadSegment = async (blob: Blob) => {
    if (uploading || blob.size === 0) return
    speaking = false
    speechStartedAt = 0
    silenceSince = 0
    uploading = true
    options.onRecognizing?.(true)

    try {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtor) {
        options.onError?.("当前环境无法解码音频")
        return
      }

      const buffer = await blob.arrayBuffer()
      // 解码要用独立的 AudioContext：主采集上下文可能处于 48k 且不能复用。
      const decoder = new AudioCtor()
      let decoded: AudioBuffer
      try {
        decoded = await decoder.decodeAudioData(buffer.slice(0))
      } finally {
        void decoder.close().catch(() => {})
      }

      const durationMs = decoded.duration * 1000
      // 太短的一段通常是噪声，不值得花一次识别调用。
      if (durationMs < MIN_SPEECH_MS) return

      const resampled = await resampleTo16k(
        decoded.getChannelData(0),
        decoded.sampleRate,
      )
      const wav = encodeWav(resampled)
      const form = new FormData()
      form.append("file", wav, "speech.wav")
      if (options.agentId) {
        form.append("agent_id", String(options.agentId))
      }
      const response = await clientFetch(
        `${resolveApiBaseURL()}/client/voice/transcribe`,
        { method: "POST", body: form },
      )
      const payload = (await response.json().catch(() => null)) as {
        status?: number
        info?: string
        data?: TranscribeResult
      } | null
      if (payload?.status !== 200) {
        options.onError?.(payload?.info || "语音识别失败")
        return
      }
      const text = payload.data?.text?.trim()
      if (text) options.onFinal(text)
    } catch (error) {
      options.onError?.(
        error instanceof Error ? error.message : "语音识别服务连接失败",
      )
    } finally {
      uploading = false
      options.onRecognizing?.(false)
    }
  }

  void navigator.mediaDevices
    .getUserMedia({
      audio: {
        echoCancellation: options.echoCancellation ?? true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
    .then((mediaStream) => {
      if (stopped) {
        mediaStream.getTracks().forEach((track) => track.stop())
        return
      }
      stream = mediaStream
      // 把这一路流交给外部（波形）复用，避免再开第二路抢设备。
      options.onStream?.(mediaStream)

      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtor) {
        options.onError?.("当前环境不支持音频采集")
        return
      }

      audioContext = new AudioCtor()
      releaseAudioContext = keepAudioContextRunning(audioContext)

      source = audioContext.createMediaStreamSource(stream)
      /*
       * 用 AnalyserNode 取实时音量，而不用 ScriptProcessorNode。
       *
       * ScriptProcessor 已被标记废弃，在较新的 Chromium 里经常不触发
       * onaudioprocess，表现正好是「波形在动、但永远切不出句子」。
       * AnalyserNode 只读不参与音频图输出，稳定得多；配合 MediaRecorder
       * 负责真正录下音频，两者各司其职。
       */
      analyser = audioContext.createAnalyser()
      analyser.fftSize = 2048
      levelBuffer = new Float32Array(analyser.fftSize)
      source.connect(analyser)

      /**
       * 开一段新的录音。
       *
       * 分片数组挂在每个 recorder 实例自己的闭包里：如果放到外边共享，
       * 切段时新一段的第一批数据会被算进上一段，识别结果就会串味。
       */
      const startRecorder = () => {
        if (!stream || stopped || recorder) return
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : ""
        let instance: MediaRecorder
        try {
          instance = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream)
        } catch {
          options.onError?.("当前环境无法开始录音")
          return
        }
        const chunks: Blob[] = []
        // 挂到实例上，切段时由 cutSegment 取走；闭包里的话外面拿不到。
        ;(instance as MediaRecorder & { __chunks?: Blob[] }).__chunks = chunks
        instance.ondataavailable = (event) => {
          if (!event.data || event.data.size === 0) return
          chunks.push(event.data)
        }
        instance.start(250)
        recorder = instance
      }

      startRecorder()

      // 每 90ms 检查一次音量，判断是否在说话、是否该切段。
      // 90ms 是响应速度和 CPU 开销的折中：比原来的 120ms 平均少等 30ms
      // 才检测到静音，而 analyser 只读 2048 个采样，开销可以忽略。
      tickTimer = window.setInterval(() => {
        if (stopped || paused || !analyser || !levelBuffer) return
        analyser.getFloatTimeDomainData(levelBuffer as Float32Array<ArrayBuffer>)
        const level = rmsOf(levelBuffer)
        options.onLevel?.(level)
        if (uploading) return

        const now = performance.now()
        /*
         * 两重判定：绝对阈值兜底，相对底噪抓「比安静时明显更响」。
         *
         * 底噪在每个 tick 里缓慢跟随：静音时快速更新，说话时不更新，
         * 否则说着说着底噪被自己抬高，判定就越来越迟钝。
         */
        const dynamicThreshold = Math.max(
          SPEECH_RMS_THRESHOLD,
          noiseFloor * SPEECH_RMS_RATIO,
        )
        const isSpeech = level >= dynamicThreshold
        if (!speaking) {
          noiseFloor = noiseFloor * 0.9 + level * 0.1
        }
        if (isSpeech) {
          if (!speaking) {
            speaking = true
            speechStartedAt = now
          }
          silenceSince = 0
          if (now - speechStartedAt >= MAX_SEGMENT_MS) {
            cutSegment()
          }
          return
        }
        if (!speaking) return
        if (silenceSince === 0) {
          silenceSince = now
          return
        }
        if (now - silenceSince >= SILENCE_HOLD_MS) {
          cutSegment()
        }
      }, 90)

      /**
       * 切一段：停掉当前 recorder 拿到完整 webm，重新开始录下一段。
       *
       * 必须 stop 再 new：MediaRecorder 实例 stop 之后不能复用，
       * 而且只有 stop 才会保证最后一段数据完整吐出。
       */
      function cutSegment() {
        if (!recorder || uploading || recorder.state === "inactive") return
        const current = recorder
        const collected =
          (current as MediaRecorder & { __chunks?: Blob[] }).__chunks ?? []
        recorder = null
        current.onstop = () => {
          /*
           * MediaRecorder 规范保证 onstop 前所有 dataavailable 都已派发完，
           * 所以这里直接取数据即可，不需要再 setTimeout 等 80ms——那 80ms
           * 既拖慢识别，又会丢掉这段里用户说的话（此时还没有新 recorder）。
           *
           * 先重启录音再上传：uploading 为真时 tickTimer 直接 return，
           * 反过来写会丢掉上传期间用户说的话。
           */
          const segments =
            (current as MediaRecorder & { __chunks?: Blob[] }).__chunks ??
            collected
          if (!stopped && !paused) startRecorder()
          if (segments.length > 0) {
            void uploadSegment(new Blob(segments, { type: current.mimeType }))
          }
        }
        try {
          current.stop()
        } catch {
          if (!stopped && !paused) startRecorder()
        }
        speaking = false
        speechStartedAt = 0
        silenceSince = 0
      }
    })
    .catch((error: unknown) => {
      /*
       * 把失败原因说清楚。
       *
       * 之前这里统一报「权限被拒绝或没有可用设备」，实际上
       * NotAllowedError（权限）、NotFoundError（没设备）、
       * NotReadableError（被别的程序占用，比如会议软件独占）
       * 的处理方式完全不同，混在一句话里没法排查。
       */
      const name = error instanceof Error ? error.name : ""
      const message =
        name === "NotAllowedError"
          ? "麦克风权限被拒绝，请在系统设置里允许本应用使用麦克风"
          : name === "NotFoundError"
            ? "没有找到可用的麦克风设备"
            : name === "NotReadableError"
              ? "麦克风被其他程序占用，请关闭会议/录音软件后重试"
              : name === "OverconstrainedError"
                ? "麦克风不支持所需的音频参数"
                : "无法打开麦克风：" +
                  (error instanceof Error ? error.message : String(error))
      options.onError?.(message)
    })

  return {
    stop: () => {
      stopped = true
      cleanup()
    },
    pause: () => {
      paused = true
      speaking = false
      silenceSince = 0
    },
    resume: () => {
      if (!stopped) paused = false
    },
  }
}
