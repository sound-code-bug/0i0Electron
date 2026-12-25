export interface GeneratedVideo {
  id: string
  taskId: number
  url: string
  coverUrl?: string
  prompt: string
  duration: number
  aspectRatio: string
  resolution: string
  pointsConsumed: number
  createdAt: number
}

export interface VideoReferenceImage {
  url: string
  dataUrl: string
  name: string
  aspect: number
}

/** 视频生成按轮次记录，与图片模式的对话时间线保持一致 */
export interface VideoRound {
  id: string
  prompt: string
  createdAt: number
  status: 'generating' | 'error' | 'done'
  progress: number
  error?: string
  model?: string
  duration: number
  durationMode: 'seconds' | 'auto'
  ratio: string
  resolution: string
  count: number
  soundOn: boolean
  /** 带参考内容时记录参考图比例；有值即表示这轮用了参考生成 */
  referenceAspect?: number
  videos: GeneratedVideo[]
}
