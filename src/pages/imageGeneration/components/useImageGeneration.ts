import { useEffect, useState } from 'react'
import { message } from '@/components/ui/message'
import {
  deleteClientImageLog,
  generateClientImage,
  getClientImageLogs,
} from '@/services/api/client-chat'
import { attachUrl } from '@/utils/attach'
import {
  createEmptyRefs,
  RATIOS,
  REF_TYPES,
  type ImageRatio,
  type ImageStyle,
} from './constants'
import type { GeneratedImage, RefKey, RefSlot } from './types'
import { fileToDataUrl } from './utils'

export function useImageGeneration() {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [ratio, setRatio] = useState<ImageRatio>('1:1')
  const [style, setStyle] = useState<ImageStyle>('none')
  const [count, setCount] = useState(1)
  const [generating, setGenerating] = useState(false)

  const [current, setCurrent] = useState<GeneratedImage | null>(null)
  const [history, setHistory] = useState<GeneratedImage[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)

  const [refs, setRefs] = useState<Record<RefKey, RefSlot>>(createEmptyRefs)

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
              ratio: item.size ?? '1:1',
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
      const response = await generateClientImage({
        prompt: prompt.trim(),
        negative_prompt: negative.trim() || undefined,
        size: size ? `${size.w}x${size.h}` : undefined,
        n: count,
        style,
        references: REF_TYPES.flatMap(({ key }) => {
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

  return {
    prompt,
    setPrompt,
    negative,
    setNegative,
    ratio,
    setRatio,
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
    refs,
    generate,
    deleteImage,
    clearHistory,
    changeReference,
    removeReference,
    updateReferenceWeight,
  }
}

export type ImageGenerationController = ReturnType<typeof useImageGeneration>
