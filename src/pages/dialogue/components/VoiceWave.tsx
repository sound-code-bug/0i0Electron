import { useEffect, useRef } from "react"

/**
 * 随麦克风音量起伏的波形。
 *
 * 静音时是一条平直低条，只有真的检测到声音才起伏。之前待机也画一段
 * 「呼吸」动画，用户没法分辨麦克风到底有没有在工作——没开麦、权限被拒、
 * 静音键按了，画面上都一样在动。这里直接取 AudioContext 的时域音量，
 * 用阈值区分静音和说话，一眼就能看出收音是否正常。
 */

const BAR_COUNT = 28
/** 低于这个音量视为静音；正常说话放大后约 0.2~1，环境底噪约 0.02~0.08。 */
const SOUND_THRESHOLD = 0.5

interface VoiceWaveProps {
  /** 麦克风是否开启；关闭时退化成一条静止细线。 */
  active: boolean
  /** 正在播放角色语音：波形改用另一套颜色，避免和「我在说」混淆。 */
  speaking?: boolean
  /**
   * 复用的麦克风流。
   *
   * 传进来就只挂 analyser，不再自己 getUserMedia。同一页面并发两路
   * 采集时 Windows/Chromium 常只给第一路数据，第二路是「无声活跃轨道」，
   * 会让波形和识别同时拿到静音。
   */
  stream?: MediaStream | null
  className?: string
}

export default function VoiceWave({
  active,
  speaking = false,
  stream = null,
  className = "",
}: VoiceWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<number | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  /** 平滑后的柱高，避免每帧抖动过大显得抽搐。 */
  const levelsRef = useRef<number[]>(new Array(BAR_COUNT).fill(0))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx2d = canvas.getContext("2d")
    if (!ctx2d) return

    let disposed = false

    const resize = () => {
      const ratio = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.round(rect.width * ratio))
      canvas.height = Math.max(1, Math.round(rect.height * ratio))
      ctx2d.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    window.addEventListener("resize", resize)

    const analyserRef: { current: AnalyserNode | null } = { current: null }
    let dataRef: Uint8Array<ArrayBuffer> | null = null

    /** volume 为放大后的音量（0~1）；低于阈值就画平直低条。 */
    const drawBars = (volume: number) => {
      const rect = canvas.getBoundingClientRect()
      const width = rect.width
      const height = rect.height
      ctx2d.clearRect(0, 0, width, height)
      const gap = width / BAR_COUNT
      const barWidth = Math.max(2, gap * 0.42)
      const sounding = active && volume > SOUND_THRESHOLD

      for (let i = 0; i < BAR_COUNT; i += 1) {
        let target = 0.05
        if (sounding) {
          // 中间的柱子更敏感，两端收敛，视觉上像一个声音包络。
          const centerDistance =
            Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2)
          const envelope = 1 - centerDistance * 0.65
          const jitter = 0.75 + Math.random() * 0.5
          target = Math.max(0.05, volume * envelope * jitter)
        }
        const level = levelsRef.current[i]
        // 上升快、回落慢：说话时立刻弹起，停顿时自然收落。
        const factor = target > level ? 0.55 : 0.12
        levelsRef.current[i] = level + (target - level) * factor
        const barHeight = Math.max(2, levelsRef.current[i] * height)
        const x = i * gap + (gap - barWidth) / 2
        const y = (height - barHeight) / 2
        ctx2d.fillStyle = speaking
          ? "rgba(255,255,255,0.72)"
          : "rgba(255,255,255,0.5)"
        ctx2d.beginPath()
        ctx2d.roundRect(x, y, barWidth, barHeight, barWidth / 2)
        ctx2d.fill()
      }
    }

    const loop = () => {
      if (disposed) return
      let volume = 0
      const analyser = analyserRef.current
      if (analyser && dataRef) {
        analyser.getByteTimeDomainData(dataRef)
        // 取时域数据的均方根，比逐点取最大值更接近「音量」的听感。
        let sum = 0
        for (let i = 0; i < dataRef.length; i += 1) {
          const v = (dataRef[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / dataRef.length)
        volume = Math.min(1, rms * 6)
      }
      drawBars(volume)
      frameRef.current = requestAnimationFrame(loop)
    }

    /**
     * 拿实时音量。
     *
     * 优先复用调用方传进来的录音流：识别和波形共用同一路麦克风，
     * 既不抢设备，也保证「波形在动」和「真的录到了」是同一件事。
     * 只有在没有外部流时才自己申请——那种情况通常出现在波形单独展示的场景。
     */
    const attachStream = (targetStream: MediaStream, owned: boolean) => {
      if (disposed) {
        if (owned) targetStream.getTracks().forEach((track) => track.stop())
        return
      }
      if (owned) streamRef.current = targetStream
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtor) return
      const context = new AudioCtor()
      contextRef.current = context
      const source = context.createMediaStreamSource(targetStream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      analyser.smoothingTimeConstant = 0.6
      source.connect(analyser)
      analyserRef.current = analyser
      dataRef = new Uint8Array(analyser.fftSize)
    }

    if (active && stream) {
      // 复用外部流：不持有所有权，停止时也不该把别人的音轨关掉。
      attachStream(stream, false)
    } else if (active && typeof navigator !== "undefined" && navigator.mediaDevices) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((owned) => attachStream(owned, true))
        .catch(() => {
          // 权限被拒 / 没有设备：保持平直细线，不弹错打断通话。
        })
    }

    loop()

    return () => {
      disposed = true
      window.removeEventListener("resize", resize)
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      void contextRef.current?.close().catch(() => {})
      contextRef.current = null
      analyserRef.current = null
      dataRef = null
    }
  }, [active, speaking, stream])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      // 尺寸交给父容器：写死 h-9 w-40 遇到父级更矮时会被压扁，
      // canvas 高度趋近 0，柱子只剩一两个像素，看起来像一条虚线。
      className={`block h-full w-full ${className}`}
    />
  )
}
