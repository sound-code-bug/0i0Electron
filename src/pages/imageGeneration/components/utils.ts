export async function fileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file)

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('读取图片失败'))
      img.src = objectUrl
    })

    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('图片尺寸无效')
    }

    const maxSide = Math.max(image.naturalWidth, image.naturalHeight)
    const scale = Math.min(1, 1280 / maxSide)
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas 不可用')

    // JPEG 不保留透明通道，先铺白底，避免透明 PNG 转成黑底。
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(image, 0, 0, width, height)

    return canvas.toDataURL('image/jpeg', 0.86)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function imageFilename(url: string): string {
  const pathname = url.split('?')[0]?.split('#')[0] ?? ''
  const name = pathname.split('/').pop()?.trim()
  return name || `generated-image-${Date.now()}.jpg`
}

interface DesktopDownloadResult {
  ok?: boolean
  canceled?: boolean
  error?: string
}

/**
 * 保存生成图片。
 *
 * Electron 环境走主进程原生保存对话框；浏览器开发环境使用 Blob 下载。
 * 返回 false 表示用户取消了保存。
 */
export async function downloadImageFile(url: string): Promise<boolean> {
  if (window.ipcRenderer?.invoke) {
    try {
      const result = (await window.ipcRenderer.invoke('image:download', {
        url,
      })) as DesktopDownloadResult
      if (result?.canceled) return false
      if (result?.ok) return true
    } catch {
      // 旧版主进程没有该 IPC 时继续走浏览器下载。
    }
  }

  const response = await fetch(url)
  if (!response.ok) throw new Error(`图片下载失败（HTTP ${response.status}）`)

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = imageFilename(url)
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  return true
}
