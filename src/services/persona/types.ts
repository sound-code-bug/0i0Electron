/**
 * 人格生命系统 —— 类型定义。
 *
 * 五层结构（参考 ALMA / PAD / OCC 的分层做法）：
 *   L1 人格（永久）    Big Five 特质 → PAD 基线
 *   L2 心情（小时级）  PAD 三维，向基线指数衰减
 *   L3 情绪（分钟级）  离散情绪 + 强度，独立衰减
 *   L4 关系（周级）    熟悉/信任/温度 + 阶段（只升不降）
 *   L5 驱力（会话级）  精力/社交/好奇
 */

export interface Traits {
  openness: number
  conscientiousness: number
  extraversion: number
  agreeableness: number
  neuroticism: number
}

/** 愉悦 / 唤醒 / 支配，取值 -1..1 */
export interface Pad {
  pleasure: number
  arousal: number
  dominance: number
}

export type EmotionKind =
  | 'joy'
  | 'delighted'
  | 'excited'
  | 'amused'
  | 'affection'
  | 'moved'
  | 'grateful'
  | 'relieved'
  | 'proud'
  | 'hopeful'
  | 'curious'
  | 'content'
  | 'calm'
  | 'shy'
  | 'surprised'
  | 'lonely'
  | 'nostalgic'
  | 'worried'
  | 'anxious'
  | 'confused'
  | 'bored'
  | 'tired'
  | 'sad'
  | 'disappointed'
  | 'frustrated'
  | 'hurt'
  | 'annoyed'
  | 'disgusted'
  | 'jealous'
  | 'guilty'
  | 'embarrassed'
  | 'helpless'

export interface EmotionState {
  kind: EmotionKind
  /** 0..1 */
  intensity: number
}

export type RelationshipStage = 0 | 1 | 2 | 3

export interface Relationship {
  /** 0..1 熟悉度，只增不减 */
  familiarity: number
  /** 0..1 信任，只增不减 */
  trust: number
  /** 0..1 当前的亲密度，会随时间回落 */
  warmth: number
  /** 0 初识 / 1 熟悉 / 2 亲近 / 3 依赖 */
  stage: RelationshipStage
}

export interface Drives {
  /** 0..1，越低越困 */
  energy: number
  /** 0..1，越高越想被陪 */
  social: number
  /** 0..1，越高越想尝试新东西 */
  curiosity: number
}

export interface PersonaState {
  traits: Traits
  /** 由特质推导的 PAD 基线，不随时间变化 */
  baseline: Pad
  mood: Pad
  emotions: EmotionState[]
  relationship: Relationship
  drives: Drives
  /** 最后一次推进状态的时间戳 */
  updatedAt: number
}

export type PersonaEvent =
  | 'pet'
  | 'hug'
  | 'pinch'
  | 'feed'
  | 'study'
  | 'chat'
  | 'ignore'

export interface PersonaSnapshot {
  stage: RelationshipStage
  stageLabel: string
  moodLabel: string
  /** 最强烈的一条情绪，没有则 null */
  dominantEmotion: EmotionState | null
  drives: Drives
}

export const STAGE_LABELS = ['初识', '熟悉', '亲近', '依赖'] as const
