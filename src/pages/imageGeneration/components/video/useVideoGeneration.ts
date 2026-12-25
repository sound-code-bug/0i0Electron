import { useCallback, useEffect, useRef, useState } from 'react'

import { message } from '@/components/ui/message'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createClientVideoTask,
  getClientVideoOptions,
  getClientVideoTask,
  type VideoOptions,
  type VideoTask,
} from '@/services/api/client-video'
import type { ClientImageReferenceAsset } from '@/services/api/client-image-reference'
import { attachUrl } from '@/utils/attach'
import { downloadVideo, videoFileName } from '@/utils/download'
import { fileToDataUrl, imageUrlToDataUrl } from '../utils'
import {
  DEFAULT_VIDEO_DURATION,
  VIDEO_RATIOS,
  type VideoFormat,
  type VideoRatio,
  type VideoResolution,
} from './constants'
import type { GeneratedVideo, VideoReferenceImage, VideoRound } from './types'

const ROUNDS_KEY = '0i0.video-generation.rounds.v1'
/** 旧版本用扁平历史记录存储，读取时迁移成轮次 */
const LEGACY_HISTORY_KEY = '0i0.video-generation.history.v1'
const ROUND_LIMIT = 12
const POLL_INTERVAL = 4000
const WAIT_TIMEOUT = 8 * 60_000

function isGeneratedVideo(value: unknown): value is GeneratedVideo {
  if (!value || typeof value !== 'object') return false
  const video = value as GeneratedVideo
  return (
    typeof video.id === 'string' &&
    typeof video.url === 'string' &&
    typeof video.prompt === 'string'
  )
}

function isStoredRound(value: unknown): value is VideoRound {
  if (!value || typeof value !== 'object') return false
  const round = value as VideoRound
  return (
    typeof round.id === 'string' &&
    typeof round.prompt === 'string' &&
    // 生成中的轮次不落盘，避免刷新后一直停在「生成中」
    round.status !== 'generating' &&
    Array.isArray(round.videos)
  )
}

function legacyToRounds(items: GeneratedVideo[]): VideoRound[] {
  return items
    .slice()
    .reverse()
    .map((video) => ({
      id: `round-${video.id}`,
      prompt: video.prompt,
      createdAt: video.createdAt,
      status: 'done' as const,
      progress: 100,
      duration: video.duration,
      durationMode: 'seconds' as const,
      ratio: video.aspectRatio,
      resolution: video.resolution,
      count: 1,
      soundOn: true,
      videos: [video],
    }))
}

function readRounds(): VideoRound[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(ROUNDS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter(isStoredRound).slice(-ROUND_LIMIT)
      }
    }
    const legacy = JSON.parse(
      window.localStorage.getItem(LEGACY_HISTORY_KEY) || '[]',
    )
    if (!Array.isArray(legacy)) return []
    return legacyToRounds(
      legacy.filter(isGeneratedVideo).slice(0, ROUND_LIMIT),
    )
  } catch {
    return []
  }
}

function writeRounds(rounds: VideoRound[]): void {
  if (typeof window === 'undefined') return
  try {
    const persistable = rounds
      .filter((round) => round.status !== 'generating')
      .slice(-ROUND_LIMIT)
    window.localStorage.setItem(ROUNDS_KEY, JSON.stringify(persistable))
    window.localStorage.removeItem(LEGACY_HISTORY_KEY)
  } catch {
    // 写入失败不影响当前视频。
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/** 远端临时地址会过期，重新查询任务换成可用地址 */
async function reconcileRemoteRounds(
  rounds: VideoRound[],
): Promise<VideoRound[]> {
  const remoteIds = new Set<string>()
  for (const round of rounds) {
    for (const video of round.videos) {
      if (video.taskId && /^https?:\/\//i.test(video.url)) {
        remoteIds.add(video.id)
      }
    }
  }
  if (!remoteIds.size) return rounds

  const updates = new Map<string, GeneratedVideo>()
  await Promise.all(
    rounds.flatMap((round) =>
      round.videos.map(async (video) => {
        if (!remoteIds.has(video.id) || !video.taskId) return
        try {
          const response = await getClientVideoTask(video.taskId)
          const task = response.data
          if (
            response.status !== 200 ||
            task?.status !== 'succeeded' ||
            !task.video_url
          ) {
            return
          }
          updates.set(video.id, {
            ...video,
            url: task.video_url,
            coverUrl: task.cover_url || video.coverUrl,
            duration: task.duration || video.duration,
            aspectRatio: task.aspect_ratio || video.aspectRatio,
            resolution: task.resolution || video.resolution,
            pointsConsumed: task.points_consumed,
          })
        } catch {
          // 远端刷新失败时保留本机记录
        }
      }),
    ),
  )
  if (!updates.size) return rounds

  return rounds.map((round) => ({
    ...round,
    videos: round.videos.map((video) => updates.get(video.id) ?? video),
  }))
}

function imageAspect(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () =>
      resolve(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? image.naturalWidth / image.naturalHeight
          : 16 / 9,
      )
    image.onerror = () => resolve(16 / 9)
    image.src = dataUrl
  })
}

function isSupportedRatio(value: string): value is VideoRatio {
  return value !== 'auto' && VIDEO_RATIOS.some((item) => item.value === value)
}

function isSupportedResolution(value: string): value is VideoResolution {
  return value === '480p' || value === '720p' || value === '1080p'
}

/** 重新生成某轮时可覆盖的参数，不传则使用输入区当前配置 */
interface GenerateOverrides {
  prompt: string
  duration: number
  durationMode: 'seconds' | 'auto'
  ratio: VideoRatio
  resolution: VideoResolution
  count: number
  soundOn: boolean
  reference: VideoReferenceImage | null
}

export function useVideoGeneration(active = true) {
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState<number>(DEFAULT_VIDEO_DURATION)
  const [ratio, setRatio] = useState<VideoRatio>('16:9')
  const [resolution, setResolution] = useState<VideoResolution>('720p')
  const [format, setFormat] = useState<VideoFormat>('mp4')
  const [durationMode, setDurationMode] = useState<'seconds' | 'auto'>('seconds')
  const [soundOn, setSoundOn] = useState(true)
  const [count, setCount] = useState(1)
  const [reference, setReference] = useState<VideoReferenceImage | null>(null)
  /** 应用内素材库弹窗（浏览器环境回退用；桌面端走独立选择器窗口） */
  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [refPicking, setRefPicking] = useState(false)

  const [options, setOptions] = useState<VideoOptions | null>(null)
  const [videoModelId, setVideoModelId] = useState('')
  const [rounds, setRounds] = useState<VideoRound[]>([])
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [generating, setGenerating] = useState(false)
  const confirmDialog = useConfirm()
  const runningRef = useRef(false)

  const applyReferenceDataUrl = useCallback(async (dataUrl: string, name?: string) => {
    const aspect = await imageAspect(dataUrl)
    setReference({ url: dataUrl, dataUrl, name: name || '参考图', aspect })
  }, [])

  const chooseReferenceFromDataUrl = useCallback(
    async (dataUrl: string, name?: string): Promise<boolean> => {
      try {
        await applyReferenceDataUrl(dataUrl, name)
        return true
      } catch (reason) {
        message.error(reason instanceof Error ? reason.message : '读取图片失败')
        return false
      }
    },
    [applyReferenceDataUrl],
  )

  const chooseReferenceFromUrl = useCallback(
    async (url: string, name?: string): Promise<boolean> => {
      try {
        const dataUrl = await imageUrlToDataUrl(attachUrl(url))
        return await chooseReferenceFromDataUrl(dataUrl, name)
      } catch (reason) {
        message.error(reason instanceof Error ? reason.message : '素材图片加载失败')
        return false
      }
    },
    [chooseReferenceFromDataUrl],
  )

  // 独立选择器窗口选中后回传 data URL：直接作为视频参考内容。
  // 仅视频模式生效，避免图片模式选素材时误写入视频参考。
  useEffect(() => {
    if (!active) return
    const api = window.referencePickerWindow
    if (!api) return
    return api.onSelected((payload) => {
      if (!payload?.dataUrl) return
      void chooseReferenceFromDataUrl(payload.dataUrl, payload.name)
    })
  }, [active, chooseReferenceFromDataUrl])

  const loadOptions = useCallback(async () => {
    try {
      const response = await getClientVideoOptions()
      if (response.status === 200 && response.data) {
        const data = response.data
        const choices = data.models?.length ? data.models : [data]
        setOptions(data)
        setVideoModelId((prev) => {
          if (prev && choices.some((item) => item.model.identifier === prev)) {
            return prev
          }
          return data.model.identifier
        })
      }
    } catch {
      // 页面仍可提交，最终价格由生成接口结算。
    }
  }, [])

  useEffect(() => {
    const saved = readRounds()
    setRounds(saved)
    setLoadingHistory(false)
    void reconcileRemoteRounds(saved).then((refreshed) => {
      if (refreshed !== saved) setRounds(refreshed)
    })
    void loadOptions()
  }, [loadOptions])

  useEffect(() => {
    if (loadingHistory) return
    writeRounds(rounds)
  }, [rounds, loadingHistory])

  const patchRound = useCallback((id: string, patch: Partial<VideoRound>) => {
    setRounds((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    )
  }, [])

  const videoModels =
    options?.models?.length ? options.models : options ? [options] : []
  const selectedVideoModel =
    videoModels.find((item) => item.model.identifier === videoModelId) ??
    videoModels[0] ??
    null
  const resolutionChoices =
    (reference
      ? selectedVideoModel?.image_to_video_resolutions
      : selectedVideoModel?.text_to_video_resolutions) ??
    selectedVideoModel?.resolutions ??
    []
  const supportedResolutions = resolutionChoices.filter(
    (item): item is VideoResolution =>
      item === '480p' || item === '720p' || item === '1080p',
  )
  const supportedRatios = selectedVideoModel?.aspect_ratios ?? []
  const supportedDurations = selectedVideoModel?.durations ?? []

  // 切换模型后，如果当前时长、画幅或清晰度不受支持，自动落到可用值。
  useEffect(() => {
    if (!selectedVideoModel) return
    const durations = selectedVideoModel.durations
    setDuration((prev) => {
      if (durations.includes(prev)) return prev
      return (
        durations.find((item) => item >= 4 && item <= 10) ??
        DEFAULT_VIDEO_DURATION
      )
    })
    const ratios = selectedVideoModel.aspect_ratios
    setRatio((prev) => {
      if (ratios.includes(prev)) return prev
      return (
        ratios.find((item): item is VideoRatio => isSupportedRatio(item)) ??
        '16:9'
      )
    })
    setResolution((prev) => {
      const choices =
        (reference
          ? selectedVideoModel.image_to_video_resolutions
          : selectedVideoModel.text_to_video_resolutions) ??
        selectedVideoModel.resolutions
      const supported = choices.filter(
        (item): item is VideoResolution =>
          item === '480p' || item === '720p' || item === '1080p',
      )
      if (!supported.length || supported.includes(prev)) return prev
      return (
        supported.find((item) => item === '720p' || item === '480p') ??
        supported[0]
      )
    })
  }, [selectedVideoModel, reference])

  const generate = async (overrides?: Partial<GenerateOverrides>) => {
    if (runningRef.current) return
    const finalPrompt = (overrides?.prompt ?? prompt).trim()
    if (!finalPrompt) return

    const nextDuration = overrides?.duration ?? duration
    const nextDurationMode = overrides?.durationMode ?? durationMode
    const nextRatio = overrides?.ratio ?? ratio
    const nextResolution = overrides?.resolution ?? resolution
    const nextCount = Math.max(1, overrides?.count ?? count)
    const nextSound = overrides?.soundOn ?? soundOn
    const nextReference =
      overrides && 'reference' in overrides
        ? overrides.reference ?? null
        : reference

    const createdAt = Date.now()
    const roundId = `round-${createdAt}`
    setRounds((items) =>
      [
        ...items,
        {
          id: roundId,
          prompt: finalPrompt,
          createdAt,
          status: 'generating' as const,
          progress: 0,
          model: selectedVideoModel?.model.identifier,
          duration: nextDuration,
          durationMode: nextDurationMode,
          ratio: nextRatio,
          resolution: nextResolution,
          count: nextCount,
          soundOn: nextSound,
          referenceAspect: nextReference?.aspect,
          videos: [],
        },
      ].slice(-ROUND_LIMIT),
    )
    runningRef.current = true
    setGenerating(true)

    const progressMap = new Map<number, number>()
    const syncProgress = () => {
      const values = Array.from(progressMap.values())
      const total = values.reduce((sum, value) => sum + value, 0)
      patchRound(roundId, {
        progress: Math.round(total / Math.max(1, values.length)),
      })
    }

    try {
      const request = {
        prompt: finalPrompt,
        model: selectedVideoModel?.model.identifier || videoModelId || undefined,
        source: 'video_generation' as const,
        duration: nextDuration,
        aspect_ratio:
          nextReference ||
          nextRatio === 'auto' ||
          (supportedRatios.length > 0 && !supportedRatios.includes(nextRatio))
            ? undefined
            : nextRatio,
        resolution: nextResolution,
        // 后端 audio 是声音描述文本：关闭声音时明确告知上游静音
        audio: nextSound ? undefined : '静音，无声音',
        reference_image: nextReference?.dataUrl,
      }
      const createdTasks: VideoTask[] = []
      for (let index = 0; index < nextCount; index += 1) {
        const created = await createClientVideoTask(request)
        if (created.status !== 200 || !created.data?.task_id) {
          throw new Error(created.info || '视频任务提交失败')
        }
        createdTasks.push(created.data)
        progressMap.set(created.data.task_id, created.data.progress ?? 0)
      }
      syncProgress()

      const deadline = Date.now() + WAIT_TIMEOUT
      const finished = await Promise.all(
        createdTasks.map(async (initial) => {
          let next = initial
          while (next.status === 'queued' || next.status === 'running') {
            if (Date.now() >= deadline) {
              throw new Error('视频生成等待超时，请稍后重新生成')
            }
            await wait(POLL_INTERVAL)
            const response = await getClientVideoTask(next.task_id)
            if (response.status !== 200 || !response.data) {
              throw new Error(response.info || '视频任务查询失败')
            }
            next = response.data
            progressMap.set(next.task_id, next.progress ?? 0)
            syncProgress()
          }
          if (next.status !== 'succeeded' || !next.video_url) {
            throw new Error(next.error || '视频生成失败')
          }
          return next
        }),
      )

      const videos: GeneratedVideo[] = finished.map((task) => ({
        id: `video-${task.task_id}`,
        taskId: task.task_id,
        url: task.video_url || '',
        coverUrl: task.cover_url || undefined,
        prompt: finalPrompt,
        duration: task.duration,
        aspectRatio: task.aspect_ratio || nextRatio,
        resolution: task.resolution || nextResolution,
        pointsConsumed: task.points_consumed,
        createdAt: Date.now(),
      }))
      patchRound(roundId, { status: 'done', progress: 100, videos })
      void loadOptions()
      message.success(
        videos.length > 1 ? `已生成 ${videos.length} 条视频` : '视频生成成功',
      )
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : '视频生成失败'
      patchRound(roundId, { status: 'error', error: text })
      message.error(text)
    } finally {
      runningRef.current = false
      setGenerating(false)
    }
  }

  /** 重新生成某轮：复用该轮的提示词与参数（参考内容不保留） */
  const regenerateRound = (round: VideoRound) => {
    if (generating) return
    void generate({
      prompt: round.prompt,
      duration: round.duration,
      durationMode: round.durationMode,
      ratio: isSupportedRatio(round.ratio) ? round.ratio : ratio,
      resolution: isSupportedResolution(round.resolution)
        ? round.resolution
        : resolution,
      count: round.count,
      soundOn: round.soundOn,
      reference: null,
    })
  }

  const removeRound = (round: VideoRound) => {
    setRounds((items) => items.filter((item) => item.id !== round.id))
  }

  const clearRounds = async () => {
    if (!rounds.length) return
    const confirmed = await confirmDialog.confirm({
      title: '清空视频记录',
      description: `当前共 ${rounds.length} 轮生成记录，只清除本机展示记录。`,
      status: 'warning',
      confirmText: '清空',
    })
    if (!confirmed) return
    setRounds([])
  }

  const downloadVideoFile = async (video: GeneratedVideo) => {
    try {
      const url = attachUrl(video.url)
      const saved = await downloadVideo(url, videoFileName(url))
      if (saved) message.success('视频下载成功')
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : '视频下载失败')
    }
  }

  const chooseReference = async (file?: File): Promise<boolean> => {
    if (!file) return false
    if (!file.type.startsWith('image/')) {
      message.error('首帧参考需要选择图片')
      return false
    }
    try {
      const dataUrl = await fileToDataUrl(file)
      await applyReferenceDataUrl(dataUrl, file.name || '首帧参考图')
      return true
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : '读取图片失败')
      return false
    }
  }

  /** 打开素材库：桌面端走独立选择器窗口，浏览器回退到应用内弹窗 */
  const openReferencePicker = () => {
    if (window.referencePickerWindow) {
      void window.referencePickerWindow.open('face')
      return
    }
    setRefPickerOpen(true)
  }

  const closeReferencePicker = () => setRefPickerOpen(false)

  /** 应用内弹窗选择素材库图片：转 dataURL 后写入视频参考内容 */
  const pickReferenceFromLibrary = async (asset: ClientImageReferenceAsset) => {
    if (refPicking) return
    setRefPicking(true)
    try {
      const dataUrl = await imageUrlToDataUrl(attachUrl(asset.image))
      await applyReferenceDataUrl(dataUrl, asset.title || '素材库图片')
      setRefPickerOpen(false)
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : '素材图片加载失败')
    } finally {
      setRefPicking(false)
    }
  }

  /** 应用内弹窗选择本地图片：填入视频参考内容 */
  const pickReferenceLocal = async (file?: File) => {
    const ok = await chooseReference(file)
    if (ok) setRefPickerOpen(false)
  }

  const estimatedPoints =
    Math.max(0, selectedVideoModel?.points_per_second ?? 0) * duration * count
  const availablePoints = options?.available_points ?? 0

  return {
    prompt,
    setPrompt,
    duration,
    setDuration,
    ratio,
    setRatio,
    resolution,
    setResolution,
    format,
    setFormat,
    durationMode,
    setDurationMode,
    soundOn,
    setSoundOn,
    count,
    setCount,
    reference,
    chooseReference,
    chooseReferenceFromDataUrl,
    chooseReferenceFromUrl,
    removeReference: () => setReference(null),
    refPickerOpen,
    refPicking,
    openReferencePicker,
    closeReferencePicker,
    pickReferenceFromLibrary,
    pickReferenceLocal,
    options,
    videoModelId,
    setVideoModelId,
    videoModels,
    selectedVideoModel,
    supportedResolutions,
    supportedRatios,
    supportedDurations,
    rounds,
    loadingHistory,
    generating,
    estimatedPoints,
    availablePoints,
    generate,
    regenerateRound,
    removeRound,
    clearRounds,
    downloadVideoFile,
    confirmDialog,
  }
}

export type VideoGenerationController = ReturnType<typeof useVideoGeneration>
