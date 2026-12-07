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
