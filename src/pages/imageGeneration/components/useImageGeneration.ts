import { useEffect, useState } from 'react'
import { message } from '@/components/ui/message'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  deleteClientImageLog,
  generateClientImage,
  getClientImageLogs,
  getClientImageOptions,
  type ClientImageOptions,
  type ImageQuality,
} from '@/services/api/client-chat'
import type { ClientImageReferenceAsset } from '@/services/api/client-image-reference'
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
import type { GeneratedImage, GenerationRound, RefKey, RefSlot } from './types'
import { downloadImageFile, fileToDataUrl, imageUrlToDataUrl } from './utils'

/** 重新生成某条时间线记录时可覆盖的参数 */
export interface GenerateOverrides {
  prompt?: string
  negative?: string
  ratio?: ImageRatio
  quality?: ImageQuality
  style?: ImageStyle
  count?: number
}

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

export function useImageGeneration(active = true) {
  const [prompt, setPrompt] = useState('')
  const [negative, setNegative] = useState('')
  const [ratio, setRatio] = useState<ImageRatio>('4:3')
  const [style, setStyle] = useState<ImageStyle>('none')
  const [count, setCount] = useState(1)
  const [generating, setGenerating] = useState(false)

  const [quality, setQuality] = useState<ImageQuality>('1k')
  const [imageOptions, setImageOptions] = useState<ClientImageOptions | null>(null)
  const [imageModelId, setImageModelId] = useState('')

  const [current, setCurrent] = useState<GeneratedImage | null>(null)
  const [history, setHistory] = useState<GeneratedImage[]>([])
  /** 对话时间线：每次生成一条记录，按时间正序排列 */
  const [rounds, setRounds] = useState<GenerationRound[]>([])
  /** 历史记录首次读取中：用于显示骨架屏，避免空状态先闪一下再跳成列表 */
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [editSource, setEditSource] = useState<GeneratedImage | null>(null)

  const [refs, setRefs] = useState<Record<RefKey, RefSlot>>(createEmptyRefs)
  /** 选择参考图弹窗：null = 关闭，RefKey = 当前定位的维度 */
  const [refPickerKey, setRefPickerKey] = useState<RefKey | null>(null)
  /** 素材转 dataURL 过程中禁用弹窗内重复点击 */
  const [refPicking, setRefPicking] = useState(false)
  /** 统一确认弹窗：清空历史这类破坏性操作不再用浏览器原生 confirm */
  const confirmDialog = useConfirm()

  const loadImageOptions = async () => {
    try {
      const response = await getClientImageOptions()
      if (response.status !== 200 || !response.data) return
      const data = response.data
      const choices = data.models?.length ? data.models : [data]
      setImageOptions(data)
      setImageModelId((prev) => {
        if (prev && choices.some((item) => item.model.identifier === prev)) {
          return prev
        }
        return data.model.identifier
      })
    } catch {
      // 价格信息获取失败不阻塞生成，按 0 展示。
    }
  }

  useEffect(() => {
    void loadImageOptions()
  }, [])

  const imageModels =
    imageOptions?.models?.length
      ? imageOptions.models
      : imageOptions
        ? [imageOptions]
        : []
  const selectedImageModel =
    imageModels.find((item) => item.model.identifier === imageModelId) ??
    imageModels[0] ??
    null

  // 切换模型后，如果当前画质低于该模型的最低档位，自动落到可用档位。
  useEffect(() => {
    if (!selectedImageModel) return
    setQuality((prev) => {
      const current = selectedImageModel.tiers.find((item) => item.key === prev)
      if (current?.available !== false) return prev
      return (
        selectedImageModel.tiers.find((item) => item.available !== false)?.key ??
        prev
      )
    })
  }, [selectedImageModel])

  // 独立选择器窗口选中后通过主进程回传结果：写进对应维度槽位。
  // 仅图片模式生效，避免视频模式选素材时误写入图片槽位。
  useEffect(() => {
    if (!active) return
    const api = window.referencePickerWindow
    if (!api) return
    return api.onSelected((payload) => {
      if (!payload?.type || !payload.dataUrl) return
      if (!REF_TYPES.some((item) => item.key === payload.type)) return
      const key = payload.type as RefKey
      setRefs((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          url: payload.dataUrl,
          dataUrl: payload.dataUrl,
          name: payload.name || '参考图',
        },
      }))
    })
  }, [active])

  useEffect(() => {
    void getClientImageLogs(20)
      .then((response) => {
        const rows = response.data?.list ?? []
        const records = rows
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
          }))
        setHistory(records)
        // 时间线按时间正序：历史的最近一条显示在最下面，和对话流一致
        setRounds(
          [...records].reverse().map((record) => ({
            id: record.id,
            prompt: record.prompt,
            ratio: record.ratio,
            style: record.style,
            status: 'done' as const,
            createdAt: record.createdAt,
            logId: record.logId,
            images: [record],
          })),
        )
        // 进页面就把最近一张铺在舞台上，否则右边只剩一句「选一张看看」，
        // 明明有历史却像空的
        setCurrent((prev) => prev ?? records[0] ?? null)
      })
      .catch(() => {
        // 图片记录加载失败不阻塞页面。
      })
      .finally(() => setLoadingHistory(false))
  }, [])

  const generate = async (overrides?: GenerateOverrides) => {
    const finalPrompt = (overrides?.prompt ?? prompt).trim()
    if (!finalPrompt || generating) return

    const finalRatio = overrides?.ratio ?? ratio
    const finalQuality = overrides?.quality ?? quality
    const finalStyle = overrides?.style ?? style
    const finalCount = overrides?.count ?? count
    const finalNegative = (overrides?.negative ?? negative).trim()

    const size = RATIOS.find((item) => item.value === finalRatio)
    const scale = QUALITY_SCALE[finalQuality]
    const references = [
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
      // 后端上限 6 张；保留原图底图在最前，其余按维度顺序取前几张
    ].slice(0, 6)

    const createdAt = Date.now()
    const roundId = `round-${createdAt}`
    const round: GenerationRound = {
      id: roundId,
      prompt: finalPrompt,
      negative: finalNegative || undefined,
      ratio: finalRatio,
      style: finalStyle,
      quality: finalQuality,
      count: finalCount,
      model:
        selectedImageModel?.model.name ||
        selectedImageModel?.model.identifier ||
        imageModelId ||
        undefined,
      referenceCount: references.length,
      status: 'generating',
      createdAt,
      images: [],
    }
    setRounds((items) => [...items, round])
    setGenerating(true)
    try {
      const response = await generateClientImage({
        prompt: finalPrompt,
        model: selectedImageModel?.model.identifier || imageModelId || undefined,
        source: 'image_generation',
        negative_prompt: finalNegative || undefined,
        size: size ? `${size.w * scale}x${size.h * scale}` : undefined,
        n: finalCount,
        style: finalStyle,
        references,
      })
      const imageUrls =
        response.data?.image_urls?.filter(Boolean) ??
        (response.data?.image_url ? [response.data.image_url] : [])
      if (imageUrls.length === 0) throw new Error('模型未返回图片')

      const generatedImages: GeneratedImage[] = imageUrls.map(
        (imageUrl, index) => ({
          id: `img-${createdAt}-${index}`,
          logId: index === 0 ? response.data.log_id : undefined,
          url: attachUrl(imageUrl),
          prompt: finalPrompt,
          ratio: finalRatio,
          style: finalStyle,
          createdAt,
        }),
      )
      setRounds((items) =>
        items.map((item) =>
          item.id === roundId
            ? {
                ...item,
                status: 'done',
                logId: response.data.log_id,
                images: generatedImages,
              }
            : item,
        ),
      )
      setCurrent(generatedImages[0] ?? null)
      setHistory((items) => [...generatedImages, ...items].slice(0, 20))
      setEditSource(null)
      // 生成后刷新余额与价格（部分模型会按实际输出档位结算）
      void loadImageOptions()
    } catch (error) {
      const reason = error instanceof Error ? error.message : '图片生成失败'
      setRounds((items) =>
        items.map((item) =>
          item.id === roundId
            ? { ...item, status: 'error', error: reason }
            : item,
        ),
      )
      message.error(reason)
    } finally {
      setGenerating(false)
    }
  }

  /** 重新生成某条历史记录：复用该条的提示词与参数 */
  const regenerateRound = (round: GenerationRound) => {
    if (generating) return
    const nextRatio = RATIOS.some((item) => item.value === round.ratio)
      ? (round.ratio as ImageRatio)
      : ratio
    const nextStyle = STYLES.some((item) => item.value === round.style)
      ? (round.style as ImageStyle)
      : style
    const nextQuality: ImageQuality =
      round.quality === '1k' || round.quality === '2k' || round.quality === '4k'
        ? round.quality
        : quality
    void generate({
      prompt: round.prompt,
      negative: round.negative,
      ratio: nextRatio,
      quality: nextQuality,
      style: nextStyle,
      count: round.count ?? 1,
    })
  }

  const deleteImage = async (id: string) => {
    const target = history.find((item) => item.id === id)
    const round = rounds.find((item) =>
      item.images.some((image) => image.id === id),
    )
    const logId = target?.logId ?? round?.logId
    if (!target && !round) return

    if (logId) {
      try {
        const response = await deleteClientImageLog(logId)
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
    setRounds((items) =>
      items.flatMap((item) => {
        if (!item.images.some((image) => image.id === id)) return [item]
        const images = item.images.filter((image) => image.id !== id)
        return images.length > 0 ? [{ ...item, images }] : []
      }),
    )
    // 删掉正在看的那张时顺手落到相邻一张，别让舞台空回「选一张看看」
    if (current?.id === id) {
      const next = history.find((item) => item.id !== id) ?? null
      setCurrent(next)
    }
  }

  const clearHistory = async () => {
    if (!history.length && !rounds.length) return
    const ok = await confirmDialog.confirm({
      title: '清空全部生成记录',
      description: `当前共 ${history.length || rounds.length} 条记录，清空后无法恢复。`,
      status: 'warning',
      confirmText: '清空',
    })
    if (!ok) return
    setHistory([])
    setRounds([])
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

  const changeReference = async (key: RefKey, file?: File): Promise<boolean> => {
    if (!file) return false
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件')
      return false
    }

    try {
      const dataUrl = await fileToDataUrl(file)
      setRefs((prev) => ({
        ...prev,
        [key]: { ...prev[key], url: dataUrl, dataUrl, name: file.name },
      }))
      return true
    } catch (error) {
      message.error(error instanceof Error ? error.message : '读取图片失败')
      return false
    }
  }

  const openReferencePicker = (key: RefKey = 'face') => {
    // 桌面端打开独立的参考图选择窗口；浏览器开发环境回退到应用内弹窗。
    if (window.referencePickerWindow) {
      void window.referencePickerWindow.open(key)
      return
    }
    setRefPickerKey(key)
  }

  const closeReferencePicker = () => setRefPickerKey(null)

  /** 弹窗内选择素材库图片：转 dataURL 后写入对应维度槽位 */
  const pickReferenceFromLibrary = async (
    key: RefKey,
    asset: ClientImageReferenceAsset,
  ) => {
    if (refPicking) return
    setRefPicking(true)
    try {
      const dataUrl = await imageUrlToDataUrl(attachUrl(asset.image))
      setRefs((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          url: dataUrl,
          dataUrl,
          name: asset.title || '素材库图片',
        },
      }))
      setRefPickerKey(null)
    } catch (error) {
      message.error(error instanceof Error ? error.message : '素材图片加载失败')
    } finally {
      setRefPicking(false)
    }
  }

  /** 弹窗内选择本地图片：只填入槽位，不上传到素材库 */
  const pickReferenceLocal = async (key: RefKey, file?: File) => {
    const ok = await changeReference(key, file)
    if (ok) setRefPickerKey(null)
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

  const tiers = selectedImageModel?.tiers ?? []
  const selectedTier = tiers.find((item) => item.key === quality)
  /** 当前画质每张消耗积分 */
  const unitPrice = selectedTier?.unit ?? 0
  /** 本次预计消耗积分（单价 × 张数） */
  const totalPrice = unitPrice * count
  const availablePoints = imageOptions?.available_points ?? 0
  const minTier = selectedImageModel?.min_tier ?? '1k'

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
    imageModelId,
    setImageModelId,
    imageModels,
    selectedImageModel,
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
    rounds,
    loadingHistory,
    previewOpen,
    setPreviewOpen,
    editSource,
    refs,
    generate,
    regenerateRound,
    downloadImage,
    editImage,
    removeEditSource,
    deleteImage,
    clearHistory,
    changeReference,
    removeReference,
    updateReferenceWeight,
    refPickerKey,
    refPicking,
    openReferencePicker,
    closeReferencePicker,
    pickReferenceFromLibrary,
    pickReferenceLocal,
    confirmDialog,
  }
}

export type ImageGenerationController = ReturnType<typeof useImageGeneration>
