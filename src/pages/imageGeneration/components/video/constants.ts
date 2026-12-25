export const VIDEO_RATIOS = [
  { label: '21:9', value: '21:9', w: 21, h: 9 },
  { label: '16:9', value: '16:9', w: 16, h: 9 },
  { label: '4:3', value: '4:3', w: 4, h: 3 },
  { label: '1:1', value: '1:1', w: 1, h: 1 },
  { label: '3:4', value: '3:4', w: 3, h: 4 },
  { label: '9:16', value: '9:16', w: 9, h: 16 },
  { label: '智能', value: 'auto', w: 1, h: 1 },
] as const

export const VIDEO_RESOLUTIONS = [
  { label: '480P', value: '480p' },
  { label: '720P', value: '720p' },
  { label: '1080P', value: '1080p' },
  { label: '4K', value: '4k' },
] as const

export const VIDEO_FORMATS = [
  { label: 'MP4', value: 'mp4' },
  { label: 'MOV', value: 'mov' },
] as const

/** 按秒数可选的时长（4s ~ 10s），实际可用项由模型配置进一步约束 */
export const VIDEO_DURATIONS = [4, 5, 6, 7, 8, 9, 10] as const

export const VIDEO_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export const DEFAULT_VIDEO_DURATION = 5

export type VideoRatio = (typeof VIDEO_RATIOS)[number]['value']
export type VideoResolution = '480p' | '720p' | '1080p'
export type VideoFormat = (typeof VIDEO_FORMATS)[number]['value']
