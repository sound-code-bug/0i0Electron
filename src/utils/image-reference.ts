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

/** 用户附图在出图时的用途。`other` 表示无法判断，宁可不发也不要发错。 */
export type ReferenceImageRole = "action" | "garment" | "other"

/**
 * 粗略判断用户附带的图片该当哪种参考图。
 *
 * 只做两种高置信度识别，其余一律 `other`：
 * - 线稿/白底线描（浅色底 + 少量深色线条 + 几乎没有彩色块 + 中间调极少）→ 姿势参考。
 *   用户拿姿势图说「这么拍一张」时，只靠文字永远复现不出那个姿势。
 * - 浅底居中主体（服装单品/商品图）→ 服装参考。四周留白是关键判据：
 *   人物照片会拍满画幅，衣服单品图不会；再用人脸肤色排除人像。
 *
 * 阈值按真实素材标定（浅灰底 0.82 亮度也要算浅底，中间调能区分线稿和黑白照片）。
 */
export async function classifyReferenceImage(
  dataUrl: string,
): Promise<ReferenceImageRole> {
  try {
    const img = await loadImage(dataUrl)
    const SIDE = 96
    const canvas = document.createElement("canvas")
    canvas.width = SIDE
    canvas.height = SIDE
    const ctx = canvas.getContext("2d")
    if (!ctx) return "other"
    ctx.drawImage(img, 0, 0, SIDE, SIDE)
    const { data } = ctx.getImageData(0, 0, SIDE, SIDE)

    let light = 0
    let mid = 0
    let dark = 0
    let chroma = 0
    let skin = 0
    let border = 0
    let borderLight = 0
    const BORDER = 8
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = 0; x < SIDE; x += 1) {
        const i = (y * SIDE + x) * 4
        const R = data[i]
        const G = data[i + 1]
        const B = data[i + 2]
        const r = R / 255
        const g = G / 255
        const b = B / 255
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        const sat = max > 0.001 ? (max - min) / max : 0
        const isLight = lum > 0.78 && sat < 0.12
        if (isLight) light += 1
        if (lum > 0.35 && lum < 0.75) mid += 1
        if (lum < 0.3) dark += 1
        if (sat > 0.22 && lum > 0.08 && lum < 0.92) chroma += 1
        // 肤色：红>绿>蓝且差值明显，用来把人像从「浅底单品图」里排掉
        if (R > G && G > B && R - B > 25 && lum > 0.3 && lum < 0.88 && sat > 0.12) {
          skin += 1
        }
        if (
          x < BORDER ||
          x >= SIDE - BORDER ||
          y < BORDER ||
          y >= SIDE - BORDER
        ) {
          border += 1
          if (isLight) borderLight += 1
        }
      }
    }
    const total = SIDE * SIDE
    const lightRatio = light / total
    const midRatio = mid / total
    const darkRatio = dark / total
    const chromaRatio = chroma / total
    const skinRatio = skin / total
    const borderLightRatio = border > 0 ? borderLight / border : 0

    // 线稿：浅底 + 细线条为主、几乎没有中间调和彩色块
    /*
     * 线条判据用 dark+mid，而不是只看 dark。
     * 线稿压到 96×96 后，2–3px 的线被抗锯齿冲成中灰，纯黑像素几乎为 0：
     * 实测一张标准白底线稿 dark=0.000 / mid=0.010，旧条件 dark>0.004 永远不成立，
     * 于是所有姿势线稿都被判成 other 丢弃——用户说「这么拍」时姿势只能靠文字编。
     */
    const inkRatio = darkRatio + midRatio
    if (
      lightRatio > 0.45 &&
      borderLightRatio > 0.55 &&
      chromaRatio < 0.06 &&
      midRatio < 0.15 &&
      inkRatio > 0.002 &&
      darkRatio < 0.35
    ) {
      return "action"
    }
    // 服装单品：浅底 + 四周留白 + 有彩色主体 + 没有人脸肤色
    if (
      lightRatio > 0.35 &&
      borderLightRatio > 0.55 &&
      chromaRatio > 0.05 &&
      skinRatio < 0.08
    ) {
      return "garment"
    }
    return "other"
  } catch {
    // 读不到像素就不要猜，交给提示词和已有逻辑。
    return "other"
  }
}
