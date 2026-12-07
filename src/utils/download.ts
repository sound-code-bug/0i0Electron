import { attachUrl } from '@/utils/attach'

/**
 * 图片保存。
 *
 * 桌面端走 IPC 直接写进系统下载目录；模型创建或导出的文件另有日期目录通道，
 * 浏览器端退化成 <a download> 触发下载。
 */

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function imageFileName(url: string, fallback?: string): string {
  const trimmed = fallback?.trim()
  if (trimmed) return trimmed

  const pathname = url.split('?')[0]?.split('#')[0] ?? ''
  const name = pathname.split('/').pop()?.trim()
  if (!name) return `image-${Date.now()}.png`
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) return `${name}.png`
  return name
}

export function videoFileName(url: string, fallback?: string): string {
  const trimmed = fallback?.trim()
  if (trimmed) return trimmed

  const pathname = url.split('?')[0]?.split('#')[0] ?? ''
  const name = pathname.split('/').pop()?.trim()
  if (!name) return `video-${Date.now()}.mp4`
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) return `${name}.mp4`
  return name
}

/** 保存媒体文件到本机下载目录；返回是否成功。 */
async function downloadFile(url: string, fileName: string): Promise<boolean> {
  const source = attachUrl(url)
  if (!source) return false
  const name = fileName

  try {
    const response = await fetch(source)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const buffer = await response.arrayBuffer()

    const bridge = typeof window !== 'undefined' ? window.dataExport : undefined
    if (bridge) {
      const saved = await bridge.save({
        fileName: name,
        base64: toBase64(buffer),
        destination: 'downloads',
      })
      if (saved.ok) return true
    }

    const objectUrl = URL.createObjectURL(new Blob([buffer]))
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = name
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000)
    return true
  } catch {
    // 跨域或网络失败时退回原地址直链
    const anchor = document.createElement('a')
    anchor.href = source
    anchor.download = name
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
    anchor.click()
    return false
  }
}

export function downloadImage(url: string, fileName?: string): Promise<boolean> {
  const source = attachUrl(url)
  return downloadFile(source, imageFileName(source, fileName))
}

export function downloadVideo(url: string, fileName?: string): Promise<boolean> {
  const source = attachUrl(url)
  return downloadFile(source, videoFileName(source, fileName))
}
