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
import { attachUrl } from '@/utils/attach'
import { downloadVideo, videoFileName } from '@/utils/download'
import { fileToDataUrl } from '@/pages/imageGeneration/components/utils'
import type {
  VideoDuration,
  VideoRatio,
  VideoResolution,
} from './constants'
import type { GeneratedVideo, VideoReferenceImage } from './types'

const HISTORY_KEY = '0i0.video-generation.history.v1'
const HISTORY_LIMIT = 16

function readHistory(): GeneratedVideo[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is GeneratedVideo =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.url === 'string' &&
          typeof item.prompt === 'string',
      )
      .slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

function writeHistory(history: GeneratedVideo[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(history.slice(0, HISTORY_LIMIT)),
    )
  } catch {
    // 历史记录写入失败不影响当前视频。
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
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

export function useVideoGeneration() {
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState<VideoDuration>(10)
  const [ratio, setRatio] = useState<VideoRatio>('16:9')
  const [resolution, setResolution] = useState<VideoResolution>('720p')
  const [reference, setReference] = useState<VideoReferenceImage | null>(null)

  const [options, setOptions] = useState<VideoOptions | null>(null)
  const [videoModelId, setVideoModelId] = useState('')
  const [task, setTask] = useState<VideoTask | null>(null)
  const [current, setCurrent] = useState<GeneratedVideo | null>(null)
  const [history, setHistory] = useState<GeneratedVideo[]>([])
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const confirmDialog = useConfirm()
  const runningRef = useRef(false)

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
    const saved = readHistory()
    setHistory(saved)
    setCurrent(saved[0] ?? null)
    void loadOptions()
  }, [loadOptions])

  const videoModels =
    options?.models?.length ? options.models : options ? [options] : []
  const selectedVideoModel =
    videoModels.find((item) => item.model.identifier === videoModelId) ??
    videoModels[0] ??
    null

  // 切换模型后，如果当前时长、画幅或清晰度不受支持，自动落到可用值。
  useEffect(() => {
    if (!selectedVideoModel) return
    setDuration((prev) =>
      selectedVideoModel.durations.includes(prev)
        ? prev
        : selectedVideoModel.durations.find(
              (item): item is VideoDuration => item === 5 || item === 10,
            ) ?? prev,
    )
    setRatio((prev) =>
      selectedVideoModel.aspect_ratios.includes(prev)
        ? prev
        : selectedVideoModel.aspect_ratios.find(
              (item): item is VideoRatio =>
                item === '16:9' || item === '9:16' || item === '1:1',
            ) ?? prev,
    )
    setResolution((prev) =>
      selectedVideoModel.resolutions.includes(prev)
        ? prev
        : selectedVideoModel.resolutions.find(
              (item): item is VideoResolution =>
                item === '480p' || item === '720p' || item === '1080p',
            ) ?? prev,
    )
  }, [selectedVideoModel])

  const generate = async () => {
    if (!prompt.trim() || runningRef.current) return
    runningRef.current = true
    setGenerating(true)
    setError('')

    try {
      const finalPrompt = prompt.trim()
      const created = await createClientVideoTask({
        prompt: finalPrompt,
        model: selectedVideoModel?.model.identifier || videoModelId || undefined,
        source: 'video_generation',
        duration,
        aspect_ratio: reference ? undefined : ratio,
        resolution,
        reference_image: reference?.dataUrl,
      })
      if (created.status !== 200 || !created.data?.task_id) {
        throw new Error(created.info || '视频任务提交失败')
      }

      let next = created.data
      setTask(next)
      const deadline = Date.now() + 8 * 60_000
      while (next.status === 'queued' || next.status === 'running') {
        if (Date.now() >= deadline) {
          throw new Error('视频生成等待超时，请稍后重新生成')
        }
        await wait(4000)
        const response = await getClientVideoTask(next.task_id)
        if (response.status !== 200 || !response.data) {
          throw new Error(response.info || '视频任务查询失败')
        }
        next = response.data
        setTask(next)
      }

      if (next.status !== 'succeeded' || !next.video_url) {
        throw new Error(next.error || '视频生成失败')
      }

      const generated: GeneratedVideo = {
        id: `video-${next.task_id}`,
        taskId: next.task_id,
        url: next.video_url,
        coverUrl: next.cover_url || undefined,
        prompt: finalPrompt,
        duration: next.duration,
        aspectRatio: next.aspect_ratio || ratio,
        resolution: next.resolution || resolution,
        pointsConsumed: next.points_consumed,
        createdAt: Date.now(),
      }
      setCurrent(generated)
      setHistory((items) => {
        const updated = [
          generated,
          ...items.filter((item) => item.id !== generated.id),
        ].slice(0, HISTORY_LIMIT)
        writeHistory(updated)
        return updated
      })
      void loadOptions()
      message.success('视频生成成功')
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : '视频生成失败'
      setError(text)
      message.error(text)
    } finally {
      runningRef.current = false
      setGenerating(false)
    }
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

  const removeHistory = (video: GeneratedVideo) => {
    const updated = history.filter((item) => item.id !== video.id)
    setHistory(updated)
    writeHistory(updated)
    if (current?.id === video.id) {
      setCurrent(updated[0] ?? null)
    }
  }

  const clearHistory = async () => {
    if (!history.length) return
    const confirmed = await confirmDialog.confirm({
      title: '清空视频记录',
      description: `当前共 ${history.length} 条生成记录，只清除本机展示记录。`,
      status: 'warning',
      confirmText: '清空',
    })
    if (!confirmed) return
    setHistory([])
    setCurrent(null)
    writeHistory([])
  }

  const chooseReference = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      message.error('首帧参考需要选择图片')
      return
    }
    try {
      const dataUrl = await fileToDataUrl(file)
      const aspect = await imageAspect(dataUrl)
      setReference({
        url: dataUrl,
        dataUrl,
        name: file.name || '首帧参考图',
        aspect,
      })
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : '读取图片失败')
    }
  }

  const estimatedPoints =
    Math.max(0, selectedVideoModel?.points_per_second ?? 0) * duration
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
    reference,
    chooseReference,
    removeReference: () => setReference(null),
    options,
    videoModelId,
    setVideoModelId,
    videoModels,
    selectedVideoModel,
    task,
    current,
    setCurrent,
    history,
    generating,
    error,
    estimatedPoints,
    availablePoints,
    generate,
    downloadVideoFile,
    removeHistory,
    clearHistory,
    confirmDialog,
  }
}

export type VideoGenerationController = ReturnType<typeof useVideoGeneration>
