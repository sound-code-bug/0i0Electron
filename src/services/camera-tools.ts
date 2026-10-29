export interface CameraFrame {
  imageDataUrl: string
  width: number
  height: number
}

/**
 * 用户明确同意后抓取一帧前置摄像头画面。
 * 只读取单帧，完成后立即停止所有媒体轨道。
 */
export async function captureCameraFrame(): Promise<CameraFrame> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前环境不支持摄像头访问')
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: 'user',
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  })

  try {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error('等待摄像头画面超时')),
        8000,
      )
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      video.onerror = () => {
        window.clearTimeout(timeout)
        reject(new Error('摄像头画面加载失败'))
      }
    })

    await video.play()
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    )

    const sourceWidth = video.videoWidth || 960
    const sourceHeight = video.videoHeight || 540
    const maxWidth = 960
    const scale = Math.min(1, maxWidth / sourceWidth)
    const width = Math.max(1, Math.round(sourceWidth * scale))
    const height = Math.max(1, Math.round(sourceHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法创建摄像头画布')
    context.drawImage(video, 0, 0, width, height)
    return {
      imageDataUrl: canvas.toDataURL('image/jpeg', 0.82),
      width,
      height,
    }
  } finally {
    stream.getTracks().forEach((track) => track.stop())
  }
}
