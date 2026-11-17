import { useEffect, useState } from 'react'
import { message } from '@/components/ui/message'
import {
  deleteClientImageLog,
  generateClientImage,
  getClientImageLogs,
  getClientImageOptions,
  type ClientImageOptions,
  type ImageQuality,
} from '@/services/api/client-chat'
import { attachUrl } from '@/utils/attach'
import {
  createEmptyRefs,
  QUALITY_SCALE,
  RATIOS,
  REF_TYPES,
  STYLES,
  type ImageRatio,
  type ImageStyle,
} from './constants'
import type { GeneratedImage, RefKey, RefSlot } from './types'
import { downloadImageFile, fileToDataUrl } from './utils'

function ratioFromSize(size: string | null | undefined): ImageRatio {
  if (!size) return '4:3'
  const direct = RATIOS.find((item) => item.value === size)
  if (direct) return direct.value
  const match = size.match(/^(\d{2,5})\s*[x×*]\s*(\d{2,5})$/i)
  if (!match) return '4:3'
  const width = Number(match[1])
  const height = Number(match[2])
  if (!(width > 0 && height > 0)) return '4:3'
  const actual = width / height
  return RATIOS.reduce((best, item) =>
    Math.abs(item.w / item.h - actual) < Math.abs(best.w / best.h - actual)
      ? item
      : best,
  ).value
}

export function useImageGeneration() {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [ratio, setRatio] = useState<ImageRatio>('4:3')
  const [style, setStyle] = useState<ImageStyle>('none')
  const [count, setCount] = useState(1)
  const [generating, setGenerating] = useState(false)

  const [quality, setQuality] = useState<ImageQuality>('1k')
  const [imageOptions, setImageOptions] = useState<ClientImageOptions | null>(null)

  const [current, setCurrent] = useState<GeneratedImage | null>(null)
  const [history, setHistory] = useState<GeneratedImage[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [editSource, setEditSource] = useState<GeneratedImage | null>(null)

  const [refs, setRefs] = useState<Record<RefKey, RefSlot>>(createEmptyRefs)

  const loadImageOptions = async () => {
    try {
      const response = await getClientImageOptions()
      if (response.status !== 200 || !response.data) return
      setImageOptions(response.data)
      setQuality((prev) => {
        const tiers = response.data.tiers ?? []
        const current = tiers.find((item) => item.key === prev)
        if (current?.available !== false) return prev
        return tiers.find((item) => item.available !== false)?.key ?? prev
      })
    } catch {
      // 价格信息获取失败不阻塞生成，按 0 展示。
    }
  }

  useEffect(() => {
    void loadImageOptions()
  }, [])

  useEffect(() => {
    void getClientImageLogs(20)
      .then((response) => {
        const rows = response.data?.list ?? []
        setHistory(
          rows
            .filter((item) => item.image_url)
            .map((item) => ({
              id: String(item.id),
              logId: item.id,
              url: attachUrl(item.image_url ?? ''),
              prompt: item.prompt,
              ratio: ratioFromSize(item.size),
              style: 'none',
              createdAt: item.created_at
                ? new Date(item.created_at).getTime()
                : Date.now(),
            })),
        )
      })
      .catch(() => {
        // 图片记录加载失败不阻塞页面。
      })
  }, [])

  const generate = async () => {
    if (!prompt.trim() || generating) return

    setGenerating(true)
    try {
      const size = RATIOS.find((item) => item.value === ratio)
      const scale = QUALITY_SCALE[quality]
      const response = await generateClientImage({
        prompt: prompt.trim(),
        source: 'image_generation',
        negative_prompt: negative.trim() || undefined,
        size: size ? `${size.w * scale}x${size.h * scale}` : undefined,
        n: count,
        style,
        references: [
          ...(editSource
            ? [
                {
                  type: 'source' as const,
                  image: editSource.url,
                  weight: 1,
                },
              ]
            : []),
          ...REF_TYPES.flatMap(({ key }) => {
            const slot = refs[key]
            return slot.dataUrl
              ? [
                  {
                    type: key,
                    image: slot.dataUrl,
                    weight: slot.weight,
                  },
                ]
              : []
          }),
        ],
      })
      const imageUrls =
        response.data?.image_urls?.filter(Boolean) ??
        (response.data?.image_url ? [response.data.image_url] : [])
      if (imageUrls.length === 0) throw new Error('模型未返回图片')

      const createdAt = Date.now()
      const generatedImages: GeneratedImage[] = imageUrls.map(
        (imageUrl, index) => ({
          id: `img-${createdAt}-${index}`,
          logId: index === 0 ? response.data.log_id : undefined,
          url: attachUrl(imageUrl),
          prompt: prompt.trim(),
          ratio,
          style,
          createdAt,
        }),
      )
      setCurrent(generatedImages[0] ?? null)
      setHistory((items) => [...generatedImages, ...items].slice(0, 20))
      setEditSource(null)
      // 生成后刷新余额与价格（部分模型会按实际输出档位结算）
      void loadImageOptions()
    } catch (error) {
      message.error(error instanceof Error ? error.message : '图片生成失败')
    } finally {
      setGenerating(false)
    }
  }

  const deleteImage = async (id: string) => {
    const target = history.find((item) => item.id === id)
    if (!target) return

    if (target.logId) {
      try {
        const response = await deleteClientImageLog(target.logId)
        if (response.status !== 200) {
          throw new Error(response.info || '删除失败')
        }
        message.success('已删除')
      } catch (error) {
        message.error(error instanceof Error ? error.message : '删除失败，请稍后重试')
        return
      }
    }

    setHistory((items) => items.filter((item) => item.id !== id))
    if (current?.id === id) setCurrent(null)
  }

  const clearHistory = () => {
    if (!history.length) return
    if (!confirm('确定清空所有历史记录吗？')) return
    setHistory([])
    setCurrent(null)
  }

  const downloadImage = async (image: GeneratedImage) => {
    try {
      const saved = await downloadImageFile(image.url)
      if (saved) message.success('图片已保存')
    } catch (error) {
      message.error(error instanceof Error ? error.message : '图片下载失败')
    }
  }

  const editImage = (image: GeneratedImage) => {
    setEditSource(image)
    setCurrent(image)
    setPrompt(image.prompt)

    setRatio(ratioFromSize(image.ratio))

    if (STYLES.some((item) => item.value === image.style)) {
      setStyle(image.style as ImageStyle)
    }

    message.info('已进入图片修改模式，请调整提示词后重新生成')
  }

  const removeEditSource = () => setEditSource(null)

  const changeReference = async (key: RefKey, file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件')
      return
    }

    try {
      const dataUrl = await fileToDataUrl(file)
      setRefs((prev) => ({
        ...prev,
        [key]: { ...prev[key], url: dataUrl, dataUrl, name: file.name },
      }))
    } catch (error) {
      message.error(error instanceof Error ? error.message : '读取图片失败')
    }
  }

  const removeReference = (key: RefKey) => {
    setRefs((prev) => {
      const old = prev[key]
      return { ...prev, [key]: { weight: old.weight } }
    })
  }

  const updateReferenceWeight = (key: RefKey, weight: number) => {
    setRefs((prev) => ({ ...prev, [key]: { ...prev[key], weight } }))
  }

  const tiers = imageOptions?.tiers ?? []
  const selectedTier = tiers.find((item) => item.key === quality)
  /** 当前画质每张消耗积分 */
  const unitPrice = selectedTier?.unit ?? 0
  /** 本次预计消耗积分（单价 × 张数） */
  const totalPrice = unitPrice * count
  const availablePoints = imageOptions?.available_points ?? 0
  const minTier = imageOptions?.min_tier ?? '1k'

  return {
    prompt,
    setPrompt,
    negative,
    setNegative,
    ratio,
    setRatio,
    quality,
    setQuality,
    tiers,
    unitPrice,
    totalPrice,
    availablePoints,
    minTier,
    style,
    setStyle,
    count,
    setCount,
    generating,
    current,
    setCurrent,
    history,
    previewOpen,
    setPreviewOpen,
    editSource,
    refs,
    generate,
    downloadImage,
    editImage,
    removeEditSource,
    deleteImage,
    clearHistory,
    changeReference,
    removeReference,
    updateReferenceWeight,
  }
}

export type ImageGenerationController = ReturnType<typeof useImageGeneration>
