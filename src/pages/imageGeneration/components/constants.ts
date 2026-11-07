import { PersonStanding, ScanFace, UserRound } from 'lucide-react'
import type { RefKey, RefSlot } from './types'

export const RATIOS = [
  { label: '1:1', value: '1:1', w: 1024, h: 1024 },
  { label: '4:3', value: '4:3', w: 1024, h: 768 },
  { label: '3:4', value: '3:4', w: 768, h: 1024 },
  { label: '16:9', value: '16:9', w: 1024, h: 576 },
  { label: '9:16', value: '9:16', w: 576, h: 1024 },
] as const

export const STYLES = [
  { label: '无', value: 'none' },
  { label: '写实', value: 'realistic' },
  { label: '动漫', value: 'anime' },
  { label: '油画', value: 'oil' },
  { label: '水彩', value: 'watercolor' },
  { label: '像素', value: 'pixel' },
  { label: '3D', value: '3d' },
] as const

export const REF_TYPES = [
  { key: 'face', label: '面部参考', icon: ScanFace },
  { key: 'character', label: '人物参考', icon: UserRound },
  { key: 'action', label: '动作参考', icon: PersonStanding },
] as const

export type ImageRatio = (typeof RATIOS)[number]['value']
export type ImageStyle = (typeof STYLES)[number]['value']

/** 画质档位对应的尺寸倍率：1K 基准 ×1，2K ×2，4K ×4 */
export const QUALITY_SCALE: Record<'1k' | '2k' | '4k', number> = {
  '1k': 1,
  '2k': 2,
  '4k': 4,
}

export const createEmptyRefs = (): Record<RefKey, RefSlot> => ({
  face: { weight: 0.9 },
  character: { weight: 0.8 },
  action: { weight: 0.9 },
})
