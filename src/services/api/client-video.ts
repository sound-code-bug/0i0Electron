import { get, post } from '@/utils/request'

export type VideoTaskStatus = 'queued' | 'running' | 'succeeded' | 'failed'

export interface VideoGenerateRequest {
  model?: string
  agentId?: number
  uuid?: string
  source?: 'conversation' | 'video_generation'
  prompt?: string
  subject?: string
  action?: string
  scene?: string
  camera?: string
  wardrobe?: string
  props?: string
  expression?: string
  lighting?: string
  style?: string
  audio?: string
  negative_prompt?: string
  duration?: number
  aspect_ratio?: string
  resolution?: string
  reference_image?: string
}

export interface VideoTask {
  task_id: number
  provider_task_id: string | null
  status: VideoTaskStatus
  progress: number
  video_url: string | null
  cover_url: string | null
  duration: number
  aspect_ratio: string
  resolution: string
  points_consumed: number
  remaining_points: number
  error: string | null
}

export interface VideoModelOptions {
  model: {
    id: number
    name: string
    identifier: string
    provider?: string
  }
  points_per_second: number
  durations: number[]
  aspect_ratios: string[]
  resolutions: string[]
  text_to_video_resolutions?: string[]
  image_to_video_resolutions?: string[]
}

export interface VideoOptions extends VideoModelOptions {
  /** 所有启用中的视频模型；每项带自己的价格与可用参数 */
  models?: VideoModelOptions[]
  available_points: number
}

interface ApiResponse<T> {
  status: number
  info: string
  data: T
}

function payload(params: VideoGenerateRequest): Record<string, unknown> {
  return {
    model: params.model,
    agent_id: params.agentId,
    uuid: params.uuid,
    source: params.source,
    prompt: params.prompt,
    subject: params.subject,
    action: params.action,
    scene: params.scene,
    camera: params.camera,
    wardrobe: params.wardrobe,
    props: params.props,
    expression: params.expression,
    lighting: params.lighting,
    style: params.style,
    audio: params.audio,
    negative_prompt: params.negative_prompt,
    duration: params.duration,
    aspect_ratio: params.aspect_ratio,
    resolution: params.resolution,
    reference_image: params.reference_image,
  }
}

export function getClientVideoOptions(): Promise<ApiResponse<VideoOptions>> {
  return get<ApiResponse<VideoOptions>>('/client/video/options', undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
}

export function createClientVideoTask(
  params: VideoGenerateRequest,
): Promise<ApiResponse<VideoTask>> {
  return post<ApiResponse<VideoTask>>('/client/video/generate', payload(params))
}

export function getClientVideoTask(id: number): Promise<ApiResponse<VideoTask>> {
  return get<ApiResponse<VideoTask>>(`/client/video/tasks/${id}`, undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
}
