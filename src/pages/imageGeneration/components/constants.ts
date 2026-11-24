import {
  Armchair,
  Clapperboard,
  Lamp,
  Palette,
  PersonStanding,
  ScanFace,
  Scissors,
  Shirt,
  Smile,
  Sparkles,
  UserRound,
} from 'lucide-react'
import type { RefKey, RefSlot } from './types'

export const RATIOS = [
  { label: '4:3', value: '4:3', w: 1024, h: 768 },
  { label: '1:1', value: '1:1', w: 1024, h: 1024 },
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

/**
 * 参考图槽位：九个画面维度，每一项都能上传一张参考图。
 *
 * 后端 ImageGenerationService 为每种类型写了独立的提取规则：
 * 面部只取五官、动作只取骨骼姿势、场景只取环境……所以上传多张也不会串味。
 * 单次请求最多 6 张，超出部分由界面提示先移除。
 */
export const REF_TYPES = [
  {
    key: 'face',
    label: '面部参考',
    icon: ScanFace,
    hint: '只取脸型、五官与气质',
    group: 'person',
  },
  {
    key: 'character',
    label: '人物参考',
    icon: UserRound,
    hint: '沿用外貌、发型与体型',
    group: 'person',
  },
  {
    key: 'action',
    label: '动作参考',
    icon: PersonStanding,
    hint: '只迁移姿势与朝向',
    group: 'person',
  },
  {
    key: 'expression',
    label: '表情参考',
    icon: Smile,
    hint: '只取表情与情绪',
    group: 'person',
  },
  {
    key: 'hair',
    label: '发型参考',
    icon: Scissors,
    hint: '只取长度、刘海与卷直',
    group: 'person',
  },
  {
    key: 'garment',
    label: '服装参考',
    icon: Shirt,
    hint: '只取款式、颜色与材质',
    group: 'person',
  },
  {
    key: 'body',
    label: '身材参考',
    icon: PersonStanding,
    hint: '只对齐身高与比例',
    group: 'person',
  },
  {
    key: 'scene',
    label: '场景参考',
    icon: Clapperboard,
    hint: '只取地点、季节与陈设',
    group: 'world',
  },
  {
    key: 'lighting',
    label: '光影参考',
    icon: Lamp,
    hint: '只取光源方向与色温',
    group: 'world',
  },
  {
    key: 'props',
    label: '道具参考',
    icon: Sparkles,
    hint: '只取道具外形与材质',
    group: 'world',
  },
  {
    key: 'furniture',
    label: '家具参考',
    icon: Armchair,
    hint: '只取家具款式与摆放',
    group: 'world',
  },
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
  expression: { weight: 0.8 },
  hair: { weight: 0.8 },
  garment: { weight: 0.8 },
  scene: { weight: 0.7 },
  lighting: { weight: 0.7 },
  props: { weight: 0.7 },
  furniture: { weight: 0.7 },
  body: { weight: 0.7 },
})

