import type { PersonaState } from './types'
import { snapshot } from './engine'

/**
 * AffectCompiler：把内部心理状态编译成「表达约束」，而不是把原始数字丢给模型。
 *
 * 这是 Andy Engine 的核心主张，也是这类系统最容易翻车的地方：
 * 模型拿到 `pleasure=0.3` 只会一头雾水或把它说成用户的情绪；
 * 拿到「温暖度高、主动性低、禁止撒娇」它才知道该怎么说话。
 */

export type ValenceBand = 'negative' | 'neutral' | 'positive'
export type ArousalBand = 'low' | 'mid' | 'high'
export type Posture =
  | 'withdrawn'
  | 'guarded'
  | 'warm'
  | 'playful'
  | 'clingy'
  | 'composed'

export interface AffectFrame {
  valence: ValenceBand
  arousal: ArousalBand
  posture: Posture
  /** 0..1 的表达约束，模型据此调语气 */
  constraints: {
    warmth: number
    directness: number
    initiative: number
    defensiveness: number
  }
  /** 允许出现的微行为（用于气泡/动作，不是台词） */
  microBehaviors: string[]
  /** 明确禁止的表达方式 */
  forbidden: string[]
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function band(value: number, low: number, high: number): 'low' | 'mid' | 'high' {
  if (value <= low) return 'low'
  if (value >= high) return 'high'
  return 'mid'
}

export function compileAffect(state: PersonaState): AffectFrame {
  const snap = snapshot(state)
  const { pleasure, arousal } = state.mood
  const { energy, social, curiosity } = state.drives
  const { warmth, stage } = state.relationship
  const dominant = snap.dominantEmotion?.kind ?? null

  const valence: ValenceBand =
    pleasure >= 0.25 ? 'positive' : pleasure <= -0.25 ? 'negative' : 'neutral'

  const arousalBand = band(arousal, -0.15, 0.35)

  let posture: Posture = 'composed'
  if (energy <= 0.25) posture = 'withdrawn'
  else if (
    dominant === 'annoyed' || dominant === 'sad' || dominant === 'disgusted' ||
    dominant === 'frustrated' || dominant === 'hurt' || dominant === 'jealous'
  ) posture = 'guarded'
  else if (
    dominant === 'lonely' || dominant === 'nostalgic' || dominant === 'worried' ||
    (social >= 0.75 && stage >= 1)
  ) posture = 'clingy'
  else if (
    dominant === 'affection' || dominant === 'joy' || dominant === 'delighted' ||
    dominant === 'moved' || dominant === 'grateful' || dominant === 'relieved' ||
    dominant === 'amused' || dominant === 'excited' || dominant === 'content'
  ) posture = warmStage(stage)
  else if (curiosity >= 0.7 && energy >= 0.4) posture = 'playful'

  // 约束不是情绪的线性刻度：低能量会压掉主动性和直接度，高防御会压低温暖
  const baseWarmth = 0.45 + warmth * 0.4 + Math.max(0, pleasure) * 0.15
  const warmthScore = clamp01(
    baseWarmth - (posture === 'guarded' ? 0.25 : 0) - (energy <= 0.25 ? 0.1 : 0),
  )
  const directness = clamp01(
    0.5 + (stage >= 2 ? 0.15 : 0) - (posture === 'guarded' ? 0.2 : 0) + (dominant === 'proud' ? 0.1 : 0),
  )
  const initiative = clamp01(
    0.2 + social * 0.45 + (posture === 'clingy' ? 0.2 : 0) - (energy <= 0.25 ? 0.25 : 0),
  )
  const defensiveness = clamp01(
    (posture === 'guarded' ? 0.55 : 0.1) + state.traits.neuroticism * 0.25,
  )

  const microBehaviors: string[] = []
  if (energy <= 0.3) microBehaviors.push('动作变慢、句子变短')
  if (social >= 0.7) microBehaviors.push('靠近你、主动找话题')
  if (dominant === 'shy') microBehaviors.push('移开视线、小声')
  if (dominant === 'proud') microBehaviors.push('抬下巴、等你夸')
  if (arousalBand === 'low') microBehaviors.push('安静的停顿')
  if (microBehaviors.length === 0) microBehaviors.push('正常呼吸、偶尔眨眼')

  const forbidden = [
    '不得把上述内在状态说成是用户的情绪',
    '不得因为情绪改变事实、编造未发生过的经历',
    '不得用情绪绑架（例如「你不理我我就难过」）',
  ]
  if (posture === 'guarded') forbidden.push('不得主动撒娇或索取安慰')
  if (energy <= 0.25) forbidden.push('不得输出长段落')

  return {
    valence,
    arousal: arousalBand,
    posture,
    constraints: {
      warmth: Number(warmthScore.toFixed(2)),
      directness: Number(directness.toFixed(2)),
      initiative: Number(initiative.toFixed(2)),
      defensiveness: Number(defensiveness.toFixed(2)),
    },
    microBehaviors,
    forbidden,
  }
}

function warmStage(stage: number): Posture {
  return stage >= 2 ? 'clingy' : 'warm'
}

/**
 * 编译后的提示词块：只给表达约束，不给原始 PAD 数字。
 * 用 XML 包起来，避免模型把它当成对话内容。
 */
export function buildAffectPrompt(state: PersonaState): string {
  const frame = compileAffect(state)
  const snap = snapshot(state)
  return [
    '<Expression purpose="tone-only">',
    `关系：${snap.stageLabel}`,
    `姿态：${frame.posture}（效价 ${frame.valence} / 唤醒 ${frame.arousal}）`,
    `语气约束：温暖 ${frame.constraints.warmth}，直接 ${frame.constraints.directness}，主动 ${frame.constraints.initiative}，防御 ${frame.constraints.defensiveness}`,
    `可用的微行为：${frame.microBehaviors.join('；')}`,
    `禁止：${frame.forbidden.join('；')}`,
    '以上只影响语气与节奏，不改变事实。',
    '</Expression>',
  ].join('\n')
}
