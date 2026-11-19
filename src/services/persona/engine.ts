import {
  STAGE_LABELS,
  type Drives,
  type EmotionKind,
  type EmotionState,
  type Pad,
  type PersonaEvent,
  type PersonaSnapshot,
  type PersonaState,
  type RelationshipStage,
  type Traits,
} from './types'

/**
 * 人格生命系统 —— 纯计算引擎。
 *
 * 不碰 IO、不碰 React、不调模型：给定「当前状态 + 时间 + 事件」，返回新状态。
 * 这样所有行为都能被单测钉住，也让后端换存储 / 前端换 UI 时不用重写规则。
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 心情回落到基线的时间尺度 */
const MOOD_HALF_LIFE = 45 * MINUTE
/** 情绪强度衰减的时间尺度 */
const EMOTION_HALF_LIFE = 4 * MINUTE
/** 亲密度回落的尺度（阶段不回退，只是温度变凉） */
const WARMTH_HALF_LIFE = 10 * DAY

const DEFAULT_TRAITS: Traits = {
  openness: 0.72,
  conscientiousness: 0.55,
  extraversion: 0.62,
  agreeableness: 0.86,
  neuroticism: 0.42,
}

const STAGE_THRESHOLDS: Array<{ at: number; stage: RelationshipStage }> = [
  { at: 0.85, stage: 3 },
  { at: 0.6, stage: 2 },
  { at: 0.3, stage: 1 },
]

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function clampPad(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(-1, value))
}

/** Big Five → PAD 基线的线性映射（Mehrabian 思路的简化版） */
export function baselineFromTraits(traits: Traits): Pad {
  const { openness, conscientiousness, extraversion, agreeableness, neuroticism } =
    traits
  return {
    pleasure: clampPad(
      (agreeableness + extraversion) / 2 - neuroticism * 0.6 - 0.15,
    ),
    arousal: clampPad((extraversion + openness) / 2 - 0.35),
    dominance: clampPad(conscientiousness * 0.8 - neuroticism * 0.4 - 0.05),
  }
}

export function createPersonaState(options: {
  traits?: Partial<Traits>
  now?: number
} = {}): PersonaState {
  const traits: Traits = { ...DEFAULT_TRAITS, ...options.traits }
  const baseline = baselineFromTraits(traits)
  return {
    traits,
    baseline,
    mood: { ...baseline },
    emotions: [],
    relationship: {
      familiarity: 0,
      trust: 0,
      warmth: 0.1,
      stage: 0,
    },
    drives: { energy: 0.8, social: 0.35, curiosity: 0.6 },
    updatedAt: options.now ?? Date.now(),
  }
}

/** 指数衰减系数：经过 elapsed 毫秒后还剩多少 */
function decayFactor(elapsedMs: number, halfLifeMs: number): number {
  if (elapsedMs <= 0) return 1
  return Math.pow(0.5, elapsedMs / halfLifeMs)
}

function mergeEmotion(
  emotions: EmotionState[],
  kind: EmotionKind,
  delta: number,
): EmotionState[] {
  const next = emotions.map((item) => ({ ...item }))
  const existing = next.find((item) => item.kind === kind)
  if (existing) {
    existing.intensity = clamp01(existing.intensity + delta)
  } else if (delta > 0) {
    next.push({ kind, intensity: clamp01(delta) })
  }
  // 同极性主导：愉悦类情绪会互相压制，避免同时"开心又难过"
  return next
    .map((item) => ({ ...item, intensity: clamp01(item.intensity) }))
    .filter((item) => item.intensity >= 0.02)
    .sort((a, b) => b.intensity - a.intensity)
    .slice(0, 4)
}

function computeStage(familiarity: number): RelationshipStage {
  for (const { at, stage } of STAGE_THRESHOLDS) {
    if (familiarity >= at) return stage
  }
  return 0
}

/**
 * 推进时间：心情回基线、情绪衰减、驱力漂移、亲密度回落。
 * 阶段只由熟悉度决定且只升不降。
 */
export function tick(state: PersonaState, now: number): PersonaState {
  const elapsed = Math.max(0, now - state.updatedAt)
  if (elapsed === 0) return state

  const moodFactor = decayFactor(elapsed, MOOD_HALF_LIFE)
  const emotionFactor = decayFactor(elapsed, EMOTION_HALF_LIFE)
  const warmthFactor = decayFactor(elapsed, WARMTH_HALF_LIFE)

  const mood: Pad = {
    pleasure: clampPad(
      state.baseline.pleasure + (state.mood.pleasure - state.baseline.pleasure) * moodFactor,
    ),
    arousal: clampPad(
      state.baseline.arousal + (state.mood.arousal - state.baseline.arousal) * moodFactor,
    ),
    dominance: clampPad(
      state.baseline.dominance +
        (state.mood.dominance - state.baseline.dominance) * moodFactor,
    ),
  }

  const emotions = state.emotions
    .map((item) => ({ ...item, intensity: item.intensity * emotionFactor }))
    .filter((item) => item.intensity >= 0.02)

  const hours = elapsed / HOUR
  const drives: Drives = {
    energy: clamp01(state.drives.energy - hours * 0.045),
    social: clamp01(state.drives.social + hours * 0.06),
    curiosity: clamp01(state.drives.curiosity + hours * 0.05),
  }

  const relationship = {
    ...state.relationship,
    warmth: clamp01(state.relationship.warmth * warmthFactor),
    stage: Math.max(
      state.relationship.stage,
      computeStage(state.relationship.familiarity),
    ) as RelationshipStage,
  }

  return { ...state, mood, emotions, drives, relationship, updatedAt: now }
}

interface EventEffect {
  mood: Partial<Pad>
  emotions: Array<{ kind: EmotionKind; delta: number }>
  familiarity?: number
  trust?: number
  warmth?: number
  drives?: Partial<Drives>
}

function effectFor(event: PersonaEvent, traits: Traits): EventEffect {
  const sensitive = 1 + traits.neuroticism * 0.6
  const warm = 1 + traits.agreeableness * 0.4
  switch (event) {
    case 'pet':
      return {
        mood: { pleasure: 0.16 * warm, arousal: 0.04 },
        emotions: [
          { kind: 'affection', delta: 0.34 * warm },
          { kind: 'calm', delta: 0.12 },
        ],
        familiarity: 0.004,
        trust: 0.002,
        warmth: 0.05,
        drives: { social: -0.08 },
      }
    case 'hug':
      return {
        mood: { pleasure: 0.26 * warm, arousal: 0.08, dominance: -0.05 },
        emotions: [
          { kind: 'affection', delta: 0.46 * warm },
          { kind: 'joy', delta: 0.2 },
        ],
        familiarity: 0.01,
        trust: 0.006,
        warmth: 0.1,
        drives: { social: -0.15, energy: 0.02 },
      }
    case 'pinch':
      return {
        mood: { pleasure: -0.22 * sensitive, arousal: 0.14 },
        emotions: [
          { kind: 'annoyed', delta: 0.3 * sensitive },
          { kind: 'shy', delta: 0.12 },
        ],
        warmth: -0.06,
        drives: { social: 0.05 },
      }
    case 'feed':
      return {
        mood: { pleasure: 0.2, arousal: -0.04 },
        emotions: [
          { kind: 'joy', delta: 0.28 },
          { kind: 'calm', delta: 0.1 },
        ],
        familiarity: 0.006,
        trust: 0.004,
        warmth: 0.05,
        drives: { energy: 0.3, social: -0.1 },
      }
    case 'study':
      return {
        mood: { pleasure: 0.06, arousal: -0.08, dominance: 0.1 },
        emotions: [
          { kind: 'curious', delta: 0.22 },
          { kind: 'proud', delta: 0.12 },
        ],
        familiarity: 0.003,
        trust: 0.002,
        drives: { curiosity: -0.25, energy: -0.08 },
      }
    case 'chat':
      return {
        mood: { pleasure: 0.08, arousal: 0.06 },
        emotions: [
          { kind: 'joy', delta: 0.14 },
          { kind: 'curious', delta: 0.08 },
        ],
        familiarity: 0.005,
        trust: 0.002,
        warmth: 0.04,
        drives: { social: -0.12, curiosity: -0.05 },
      }
    case 'ignore':
      return {
        mood: { pleasure: -0.06 * sensitive, arousal: -0.05 },
        emotions: [
          { kind: 'lonely', delta: 0.18 * sensitive },
          { kind: 'sad', delta: 0.08 * sensitive },
        ],
        warmth: -0.04,
        drives: { social: 0.12 },
      }
  }
}

export function applyEvent(
  state: PersonaState,
  event: PersonaEvent,
  now: number,
  intensity = 1,
): PersonaState {
  const current = tick(state, now)
  const effect = effectFor(event, current.traits)
  const scale = clamp01(intensity)

  const mood: Pad = {
    pleasure: clampPad(current.mood.pleasure + (effect.mood.pleasure ?? 0) * scale),
    arousal: clampPad(current.mood.arousal + (effect.mood.arousal ?? 0) * scale),
    dominance: clampPad(
      current.mood.dominance + (effect.mood.dominance ?? 0) * scale,
    ),
  }

  let emotions = current.emotions
  for (const { kind, delta } of effect.emotions) {
    emotions = mergeEmotion(emotions, kind, delta * scale)
  }

  const familiarity = clamp01(
    current.relationship.familiarity + (effect.familiarity ?? 0) * scale,
  )

  return {
    ...current,
    mood,
    emotions,
    relationship: {
      familiarity,
      trust: clamp01(current.relationship.trust + (effect.trust ?? 0) * scale),
      warmth: clamp01(current.relationship.warmth + (effect.warmth ?? 0) * scale),
      stage: Math.max(
        current.relationship.stage,
        computeStage(familiarity),
      ) as RelationshipStage,
    },
    drives: {
      energy: clamp01(current.drives.energy + (effect.drives?.energy ?? 0) * scale),
      social: clamp01(current.drives.social + (effect.drives?.social ?? 0) * scale),
      curiosity: clamp01(
        current.drives.curiosity + (effect.drives?.curiosity ?? 0) * scale,
      ),
    },
    updatedAt: now,
  }
}

/** 两次重评之间至少隔多久，避免每轮都"想通一次"显得廉价 */
const REAPPRAISAL_MIN_GAP = 25 * MINUTE

/** 会被认知重评处理的负面情绪 */
const NEGATIVE_EMOTIONS: EmotionKind[] = [
  'sad', 'annoyed', 'anxious', 'lonely', 'disappointed', 'frustrated',
  'hurt', 'embarrassed', 'confused', 'worried', 'bored', 'tired',
  'jealous', 'nostalgic', 'helpless', 'disgusted', 'guilty',
]

export interface ReappraisalResult {
  state: PersonaState
  /** 这次想通了什么（用于日志或气泡，不必展示给用户） */
  notes: string[]
}

/**
 * 认知重评：负面情绪不是简单衰减，而是被"重新解释"后主动下调。
 *
 * 和 tick 的区别：tick 是时间把情绪冲淡；reappraise 是她把这件事想开了。
 * 所以它作用在**残留的坏心情**上（情绪本身几分钟就散了，心情能挂几小时），
 * 把心情往基线拉，并且只在隔了一段时间之后发生。
 */
export function reappraise(state: PersonaState, now: number): ReappraisalResult {
  const current = tick(state, now)
  const elapsed = now - state.updatedAt
  if (elapsed < REAPPRAISAL_MIN_GAP) {
    return { state: current, notes: [] }
  }

  const notes: string[] = []
  let pleasure = current.mood.pleasure

  // 还沉浸在坏心情里（明显低于人格基线）才会发生重评
  const gap = current.baseline.pleasure - current.mood.pleasure
  if (gap > 0.05) {
    const ease = clamp01(
      0.35 + current.traits.openness * 0.25 + current.traits.agreeableness * 0.15,
    )
    pleasure = clampPad(pleasure + gap * ease)
    notes.push('把不开心重新想了一遍，没那么重了')
  }

  // 如果还有没散尽的负面情绪，顺带再压一档
  const emotions = current.emotions.map((emotion) => {
    if (!NEGATIVE_EMOTIONS.includes(emotion.kind)) return emotion
    if (emotion.intensity < 0.05) return emotion
    return { ...emotion, intensity: emotion.intensity * 0.55 }
  })

  if (notes.length === 0) return { state: { ...current, emotions }, notes }

  return {
    state: {
      ...current,
      emotions: emotions.filter((item) => item.intensity >= 0.02),
      mood: { ...current.mood, pleasure },
      updatedAt: now,
    },
    notes,
  }
}

const POSITIVE = /(喜欢|开心|谢谢|抱抱|陪你|可爱|厉害|爱你|好棒|想你|温暖|舒服)/
const NEGATIVE = /(讨厌|滚|烦|生气|难过|伤心|丑|闭嘴|没用|失望|讨厌你|离开)/

const EMOTION_KINDS = new Set<EmotionKind>([
  'joy',
  'delighted',
  'excited',
  'amused',
  'affection',
  'moved',
  'grateful',
  'relieved',
  'proud',
  'hopeful',
  'curious',
  'content',
  'calm',
  'shy',
  'surprised',
  'lonely',
  'nostalgic',
  'worried',
  'anxious',
  'confused',
  'bored',
  'tired',
  'sad',
  'disappointed',
  'frustrated',
  'hurt',
  'annoyed',
  'disgusted',
  'jealous',
  'guilty',
  'embarrassed',
  'helpless',
])

export interface Appraisal {
  valence?: number
  arousal?: number
  emotion?: string
  intensity?: number
}

/**
 * 应用「模型自评」：这是生命体的主要状态来源。
 *
 * 和 appraiseText 的区别：那个是猜用户说了什么，这个是模型对自己这一轮的内省，
 * 能反映「被夸了有点害羞」这类只存在于角色内部的变化。
 */
export function applyAppraisal(
  state: PersonaState,
  appraisal: Appraisal,
  now: number,
): PersonaState {
  const current = tick(state, now)
  const valence = clampPad(appraisal.valence ?? 0)
  const arousal = clampPad(appraisal.arousal ?? 0)

  let emotions = current.emotions
  const kind = appraisal.emotion as EmotionKind | undefined
  if (kind && EMOTION_KINDS.has(kind)) {
    emotions = mergeEmotion(emotions, kind, clamp01(appraisal.intensity ?? 0.3))
  }

  return {
    ...current,
    mood: {
      pleasure: clampPad(current.mood.pleasure + valence * 0.18),
      arousal: clampPad(current.mood.arousal + arousal * 0.12),
      dominance: current.mood.dominance,
    },
    emotions,
    updatedAt: now,
  }
}

/** 从一句话里估一个 -1..1 的情绪倾向（只作为输入信号，不代替模型判断） */
export function appraiseText(text: string): number {
  if (!text) return 0
  const positive = POSITIVE.test(text) ? 1 : 0
  const negative = NEGATIVE.test(text) ? 1 : 0
  return positive - negative
}

export function applyChat(
  state: PersonaState,
  text: string,
  now: number,
): PersonaState {
  const next = applyEvent(state, 'chat', now)
  const valence = appraiseText(text)
  if (valence === 0) return next

  const sensitive = 1 + next.traits.neuroticism * 0.5
  const delta = valence > 0 ? 0.12 : -0.16 * sensitive
  return {
    ...next,
    mood: {
      ...next.mood,
      pleasure: clampPad(next.mood.pleasure + delta),
    },
    emotions:
      valence > 0
        ? mergeEmotion(next.emotions, 'joy', 0.16)
        : mergeEmotion(next.emotions, 'sad', 0.2 * sensitive),
  }
}

function moodLabel(mood: Pad, dominant: EmotionState | null): string {
  if (dominant) {
    const labels: Record<EmotionKind, string> = {
      joy: '心情不错',
      delighted: '雀跃',
      excited: '很兴奋',
      amused: '被逗乐了',
      affection: '黏着你',
      moved: '有点感动',
      grateful: '心里感激',
      relieved: '松了口气',
      proud: '有点小得意',
      hopeful: '有点憧憬',
      curious: '有点好奇',
      content: '挺惬意',
      calm: '安静待机',
      shy: '害羞',
      surprised: '有点意外',
      lonely: '有点想你',
      nostalgic: '有点怅然',
      worried: '有点担心',
      anxious: '不安',
      confused: '有点茫然',
      bored: '有点没劲',
      tired: '累了',
      sad: '难过',
      disappointed: '有点失落',
      frustrated: '有点挫败',
      hurt: '有点委屈',
      annoyed: '不太高兴',
      disgusted: '有点排斥',
      jealous: '有点吃醋',
      guilty: '有点愧疚',
      embarrassed: '有点尴尬',
      helpless: '有点无力',
    }
    if (dominant.intensity >= 0.25) return labels[dominant.kind]
  }
  if (mood.pleasure >= 0.35) return mood.arousal >= 0.3 ? '很兴奋' : '心情不错'
  if (mood.pleasure <= -0.3) return mood.arousal >= 0.2 ? '不太高兴' : '低落'
  return '安静待机'
}

export function snapshot(state: PersonaState): PersonaSnapshot {
  const dominant = state.emotions.length > 0 ? state.emotions[0] : null
  return {
    stage: state.relationship.stage,
    stageLabel: STAGE_LABELS[state.relationship.stage],
    moodLabel: moodLabel(state.mood, dominant),
    dominantEmotion: dominant,
    drives: { ...state.drives },
  }
}

/**
 * 给模型的人格注入块。
 *
 * 关键约束（踩过的坑）：只影响语气/能量/节奏，不影响事实；且绝不能说成是用户的情绪。
 */
export function buildPersonaPrompt(state: PersonaState): string {
  const snap = snapshot(state)
  const emotion = snap.dominantEmotion
    ? `${snap.dominantEmotion.kind}(${snap.dominantEmotion.intensity.toFixed(2)})`
    : '无明显情绪'
  return [
    '<InnerState purpose="tone-calibration">',
    '这是「你自己」当前的内在状态，只用来校准语气、用词、能量和节奏。',
    '禁止把这里的情绪说成是用户的；禁止用它改变事实或编造经历。',
    `关系阶段：${snap.stageLabel}（熟悉度 ${state.relationship.familiarity.toFixed(2)}，信任 ${state.relationship.trust.toFixed(2)}）`,
    `心情：${snap.moodLabel}（P ${state.mood.pleasure.toFixed(2)} / A ${state.mood.arousal.toFixed(2)} / D ${state.mood.dominance.toFixed(2)}）`,
    `主导情绪：${emotion}`,
    `驱力：精力 ${state.drives.energy.toFixed(2)}，想被陪 ${state.drives.social.toFixed(2)}，好奇 ${state.drives.curiosity.toFixed(2)}`,
    '</InnerState>',
  ].join('\n')
}
