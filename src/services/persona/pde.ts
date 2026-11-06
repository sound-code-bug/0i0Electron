import { snapshot } from './engine'
import type { PersonaState } from './types'

/**
 * Persona Decision Engine（简版）。
 *
 * 生成回复之前先做一次「她想干什么」的选择，再把动作和内在状态一起交给模型。
 * 这样同一句话在不同状态下会得到不同的反应，而不是每轮都靠提示词即兴发挥。
 *
 * 参考 Eros 的 PDE 与 Andy 的 ActionCandidate/UtilitySelector：
 * 先算候选动作的效用，再取最高分，并保留打分明细供调试。
 */

export type PersonaAction =
  | 'approach'
  | 'comfort'
  | 'tease'
  | 'rest'
  | 'study'
  | 'withdraw'
  | 'ask_attention'

export interface ActionContext {
  /** 用户这轮说的话 */
  userText?: string
  /** 当前小时（0-23），用于昼夜影响 */
  hour?: number
  /** 是否正在学习/喂饭等特殊状态 */
  busy?: boolean
}

export interface ActionScore {
  action: PersonaAction
  score: number
}

export interface ActionDecision {
  action: PersonaAction
  score: number
  /** 打分明细，便于调试「她为什么这样反应」 */
  reasons: string[]
  alternatives: ActionScore[]
}

const SAD_WORDS = /(难过|伤心|委屈|累|烦|孤独|寂寞|不开心|想哭|崩溃|压力)/
const HAPPY_WORDS = /(开心|高兴|谢谢|喜欢|好棒|厉害|陪你|抱抱)/

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function isNight(hour?: number): boolean {
  if (typeof hour !== 'number') return false
  return hour >= 0 && hour < 6
}

export function decideAction(
  state: PersonaState,
  context: ActionContext = {},
): ActionDecision {
  const snap = snapshot(state)
  const { energy, social, curiosity } = state.drives
  const { warmth, stage } = state.relationship
  const sad = context.userText ? SAD_WORDS.test(context.userText) : false
  const happy = context.userText ? HAPPY_WORDS.test(context.userText) : false
  const night = isNight(context.hour)

  const scores: ActionScore[] = []
  const reasons: string[] = []

  const push = (action: PersonaAction, score: number, reason: string) => {
    scores.push({ action, score: clamp01(score) })
    reasons.push(`${action}=${score.toFixed(2)}（${reason}）`)
  }

  // 困了就休息：低能量最强势
  push('rest', (1 - energy) * 0.9 + (night ? 0.2 : 0), `精力 ${energy.toFixed(2)}`)

  // 想被陪：社交驱力高、关系够近才敢主动
  push(
    'ask_attention',
    social * (0.55 + warmth * 0.35) + (stage >= 2 ? 0.1 : 0) - (night ? 0.1 : 0),
    `社交 ${social.toFixed(2)} / 温度 ${warmth.toFixed(2)}`,
  )

  // 安慰：用户情绪低落 + 关系够近
  push(
    'comfort',
    sad ? 0.6 + warmth * 0.3 + (stage >= 1 ? 0.15 : 0) : 0,
    sad ? '用户情绪低落' : '用户情绪平稳',
  )

  // 逗一下：心情好 + 玩心够
  push(
    'tease',
    (state.mood.pleasure > 0.2 ? 0.35 : 0) + curiosity * 0.45 + (happy ? 0.15 : 0),
    `愉悦 ${state.mood.pleasure.toFixed(2)} / 好奇 ${curiosity.toFixed(2)}`,
  )

  // 学习：好奇高、精力够、不忙
  push(
    'study',
    context.busy ? 0 : curiosity * 0.55 + (energy > 0.4 ? 0.1 : 0),
    context.busy ? '正在忙' : `好奇 ${curiosity.toFixed(2)}`,
  )

  // 退缩：心情差 + 神经质高
  push(
    'withdraw',
    (state.mood.pleasure < -0.2 ? 0.4 : 0) + state.traits.neuroticism * 0.35,
    `愉悦 ${state.mood.pleasure.toFixed(2)} / 神经质 ${state.traits.neuroticism.toFixed(2)}`,
  )

  // 靠近：默认的温和选项，关系越近越容易选
  push(
    'approach',
    0.3 + warmth * 0.3 + (stage >= 2 ? 0.1 : 0) - (night ? 0.05 : 0),
    `温度 ${warmth.toFixed(2)}`,
  )

  const ranked = [...scores].sort((a, b) => b.score - a.score)
  const top = ranked[0] ?? { action: 'approach' as PersonaAction, score: 0 }

  return {
    action: top.action,
    score: Number(top.score.toFixed(2)),
    reasons,
    alternatives: ranked.map((item) => ({
      action: item.action,
      score: Number(item.score.toFixed(2)),
    })),
  }
}

/** 把决策结果渲染成给模型的一句意图说明（不暴露打分） */
export function describeAction(decision: ActionDecision): string {
  const intent: Record<PersonaAction, string> = {
    approach: '你想靠近一点，自然地接话',
    comfort: '你想先安抚对方的情绪，再谈别的',
    tease: '你想打趣一下，语气轻快',
    rest: '你想歇一会儿，回复要短',
    study: '你想继续看书，回应带点分心',
    withdraw: '你想安静一下，不太想多说',
    ask_attention: '你想被注意到，会主动找话题',
  }
  return intent[decision.action]
}
