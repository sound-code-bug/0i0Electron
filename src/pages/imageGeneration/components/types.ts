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

export type RefKey = 'face' | 'character' | 'action'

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
