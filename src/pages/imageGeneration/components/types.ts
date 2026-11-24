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
