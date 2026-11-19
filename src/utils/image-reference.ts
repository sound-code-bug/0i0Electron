/** 把图片 URL 转成 dataURL（供后端作为参考图，避免相对路径 / 跨域不可达问题） */
export async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`加载失败：${res.status}`)
  const blob = await res.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('读取失败'))
    reader.readAsDataURL(blob)
  })
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  // 用 window.Image 避免与 lucide 的 Image 图标组件重名冲突
  const img = new window.Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('图片加载失败'))
    img.src = url
  })
  return img
}

/**
 * 把本地图片压到最长边不超过 maxSide。
 *
 * desktop_read_file 读回来的图片可能是 4K 截图或原图，直接塞进多模态请求
 * 会让下一轮 input token 暴涨；这里只在超限时缩放并转成 JPEG。
 */
export async function clampImageForModel(
  dataUrl: string,
  maxSide = 1280,
): Promise<string> {
  try {
    const img = await loadImage(dataUrl)
    const longest = Math.max(img.naturalWidth, img.naturalHeight)
    if (!longest || longest <= maxSide) return dataUrl
    const scale = maxSide / longest
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return dataUrl
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.88)
  } catch {
    // 缩放失败就退回原图，至少模型还能看到内容。
    return dataUrl
  }
}

/**
 * 身材参考：保留头像里的完整人物（头、肩、胸、腰），裁成 3:4 但不切掉身体。
 * 全身照只靠 face 参考时，模型没有头身比可依，容易生成九头身/长腿。
 */
export async function prepareBodyReference(url: string): Promise<string> {
  const img = await loadImage(url)
  const TW = 768
  const TH = 1024
  const canvas = document.createElement('canvas')
  canvas.width = TW
  canvas.height = TH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 不可用')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, TW, TH)
  const scale = Math.min(TW / img.naturalWidth, TH / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (TW - w) / 2, (TH - h) / 2, w, h)
  return canvas.toDataURL('image/jpeg', 0.86)
}

/**
 * 把头像参考图预处理为 3:4（模糊扩展背景 + 原图等比居中，不拉伸原图）。
 * 与后端 prepareImageReference 同一套方案：避免正方形头像被模型拉伸成竖图导致变形。
 */
export async function prepareIconReference(url: string): Promise<string> {
  const img = await loadImage(url)
  // 只裁面部区域（与后端一致：横向中间 60%，纵向顶部 70%），
  // 避免整张头像作为参考导致模型照抄构图/服装
  const cropW = Math.max(1, Math.round(img.naturalWidth * 0.6))
  const cropH = Math.max(1, Math.round(img.naturalHeight * 0.7))
  const cropX = Math.round((img.naturalWidth - cropW) / 2)
  const faceCanvas = document.createElement('canvas')
  faceCanvas.width = cropW
  faceCanvas.height = cropH
  const faceCtx = faceCanvas.getContext('2d')
  if (!faceCtx) throw new Error('canvas 不可用')
  faceCtx.drawImage(img, cropX, 0, cropW, cropH, 0, 0, cropW, cropH)

  const TW = 1080
  const TH = 1440
  const canvas = document.createElement('canvas')
  canvas.width = TW
  canvas.height = TH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 不可用')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, TW, TH)

  // 背景层：cover 放大 + 模糊
  const coverScale = Math.max(TW / cropW, TH / cropH)
  const cw = cropW * coverScale
  const ch = cropH * coverScale
  ctx.filter = 'blur(24px)'
  ctx.drawImage(faceCanvas, (TW - cw) / 2, (TH - ch) / 2, cw, ch)
  ctx.filter = 'none'

  // 前景层：contain 等比缩放居中
  const fitScale = Math.min(TW / cropW, TH / cropH)
  const fw = cropW * fitScale
  const fh = cropH * fitScale
  ctx.drawImage(faceCanvas, (TW - fw) / 2, (TH - fh) / 2, fw, fh)
  return canvas.toDataURL('image/jpeg', 0.86)
}
