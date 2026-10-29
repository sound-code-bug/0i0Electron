import { useSyncExternalStore } from 'react'

export type CameraSessionStatus = 'idle' | 'starting' | 'active' | 'error'

export interface CameraSessionSnapshot {
  status: CameraSessionStatus
  error?: string
  lastFrameAt?: number
  lastChangedAt?: number
}

export interface CameraSessionFrame {
  imageDataUrl: string
  width: number
  height: number
  changed: boolean
}

let snapshot: CameraSessionSnapshot = { status: 'idle' }
let stream: MediaStream | null = null
let video: HTMLVideoElement | null = null
let startPromise: Promise<void> | null = null
let lastFingerprint: number[] | null = null

const listeners = new Set<() => void>()

function emit(next: CameraSessionSnapshot): void {
  snapshot = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getCameraSessionSnapshot(): CameraSessionSnapshot {
  return snapshot
}

export function getCameraSessionStream(): MediaStream | null {
  return stream
}

export function useCameraSession(): CameraSessionSnapshot {
  return useSyncExternalStore(
    subscribe,
    getCameraSessionSnapshot,
    getCameraSessionSnapshot,
  )
}

function stopTracks(): void {
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
  if (video) {
    video.pause()
    video.srcObject = null
  }
  video = null
  lastFingerprint = null
}

async function waitForVideoReady(target: HTMLVideoElement): Promise<void> {
  if (target.readyState >= 2 && target.videoWidth > 0) return
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error('等待摄像头画面超时')),
      8000,
    )
    target.onloadeddata = () => {
      window.clearTimeout(timeout)
      resolve()
    }
    target.onerror = () => {
      window.clearTimeout(timeout)
      reject(new Error('摄像头画面加载失败'))
    }
  })
}

export async function startCameraSession(): Promise<void> {
  if (snapshot.status === 'active') return
  if (startPromise) return startPromise

  startPromise = (async () => {
    emit({ status: 'starting' })
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('当前环境不支持摄像头访问')
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 960 },
          height: { ideal: 540 },
        },
      })
      video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      await waitForVideoReady(video)
      await video.play()
      stream.getVideoTracks()[0]?.addEventListener(
        'ended',
        () => stopCameraSession(),
        { once: true },
      )
      emit({ status: 'active' })
    } catch (error) {
      stopTracks()
      const message =
        error instanceof Error ? error.message : '摄像头开启失败'
      emit({ status: 'error', error: message })
      throw error
    } finally {
      startPromise = null
    }
  })()

  return startPromise
}

export function stopCameraSession(): void {
  stopTracks()
  emit({ status: 'idle' })
}

function frameFingerprint(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): number[] {
  const sampleWidth = 32
  const sampleHeight = 18
  const canvas = document.createElement('canvas')
  canvas.width = sampleWidth
  canvas.height = sampleHeight
  const sample = canvas.getContext('2d')
  if (!sample) return []
  sample.drawImage(
    context.canvas,
    0,
    0,
    width,
    height,
    0,
    0,
    sampleWidth,
    sampleHeight,
  )
  const data = sample.getImageData(0, 0, sampleWidth, sampleHeight).data
  const fingerprint: number[] = []
  for (let index = 0; index < data.length; index += 4) {
    fingerprint.push(
      (data[index] * 0.299 +
        data[index + 1] * 0.587 +
        data[index + 2] * 0.114) /
        255,
    )
  }
  return fingerprint
}

export async function captureCameraSessionFrame(options?: {
  force?: boolean
  changeThreshold?: number
}): Promise<CameraSessionFrame | null> {
  if (snapshot.status !== 'active' || !video) return null
  await waitForVideoReady(video)

  const sourceWidth = video.videoWidth || 960
  const sourceHeight = video.videoHeight || 540
  const width = Math.min(640, sourceWidth)
  const height = Math.max(1, Math.round((sourceHeight / sourceWidth) * width))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('无法创建摄像头画布')
  context.drawImage(video, 0, 0, width, height)

  const fingerprint = frameFingerprint(context, width, height)
  const threshold = options?.changeThreshold ?? 0.075
  const changed =
    !lastFingerprint ||
    options?.force === true ||
    fingerprint.reduce(
      (sum, value, index) =>
        sum + Math.abs(value - (lastFingerprint?.[index] ?? value)),
      0,
    ) /
      Math.max(1, fingerprint.length) >=
      threshold

  const now = Date.now()
  if (changed) {
    lastFingerprint = fingerprint
    emit({
      status: 'active',
      lastFrameAt: now,
      lastChangedAt: now,
    })
  }

  return {
    imageDataUrl: canvas.toDataURL('image/jpeg', 0.78),
    width,
    height,
    changed,
  }
}
