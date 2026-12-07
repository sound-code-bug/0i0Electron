export const VIDEO_RATIOS = [
  { label: '横屏', value: '16:9' },
  { label: '竖屏', value: '9:16' },
  { label: '方形', value: '1:1' },
] as const

export const VIDEO_DURATIONS = [
  { label: '5 秒', value: 5 },
  { label: '10 秒', value: 10 },
] as const

export const VIDEO_RESOLUTIONS = [
  { label: '流畅', value: '480p' },
  { label: '高清', value: '720p' },
  { label: '超清', value: '1080p' },
] as const

export type VideoRatio = (typeof VIDEO_RATIOS)[number]['value']
export type VideoDuration = (typeof VIDEO_DURATIONS)[number]['value']
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number]['value']
