export interface GeneratedImage {
  id: string
  /** 后端图片生成记录 ID，仅已持久化记录可调用删除接口 */
  logId?: number
  url: string
  prompt: string
  ratio: string
  style: string
  createdAt: number
}

/** 对话时间线中的一次生成：包含提示词、参数快照与结果（或失败原因） */
export interface GenerationRound {
  id: string
  prompt: string
  negative?: string
  ratio: string
  style: string
  quality?: string
  count?: number
  model?: string
  /** 本次携带的参考图数量（含修改底图） */
  referenceCount?: number
  status: 'generating' | 'done' | 'error'
  error?: string
  createdAt: number
  /** 后端 log_id，失败时可作为 request id 展示 */
  logId?: number
  images: GeneratedImage[]
}

/**
 * 参考图槽位：与后端 ImageReference.type 一一对应。
 *
 * 九个语义维度 + 服装/身材，后端对每种类型都有独立的约束说明，
 * 视频/图片模型会按类型分别提取面部、动作、表情、场景等特征。
 */
export type RefKey =
  | 'face'
  | 'character'
  | 'action'
  | 'expression'
  | 'hair'
  | 'garment'
  | 'scene'
  | 'lighting'
  | 'props'
  | 'furniture'
  | 'body'

export interface RefSlot {
  /** 本地预览地址 */
  url?: string
  /** 提交给后端的参考图 data URL */
  dataUrl?: string
  /** 文件名 */
  name?: string
  /** 参考强度 0 ~ 1 */
  weight: number
}
