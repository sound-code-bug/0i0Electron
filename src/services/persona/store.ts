import {
  applyAppraisal,
  applyChat,
  applyEvent,
  createPersonaState,
  reappraise,
  tick,
  type Appraisal,
} from './engine'
import type { PersonaEvent, PersonaState } from './types'

/**
 * 人格状态的本地持久化。
 *
 * 存 localStorage 而不是另开 IPC：这个项目本来就是这么做的
 * （`digital-life:conversation-uuid`、`digital-life:react-settings`），
 * Electron 的 profile 会保留，关掉程序再开还在。
 *
 * 一个角色一个 key：`persona:<soulKey>`，和 SOUL.md 的目录名对齐，
 * 这样人格文本和状态永远不会错位。
 */

const PREFIX = 'persona:'
const VERSION = 1

interface StoredState {
  version: number
  state: PersonaState
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function personaKey(soulKey: string): string {
  return `${PREFIX}${soulKey || 'default'}`
}

/** 从存储读出状态；没有或损坏时返回 null（由调用方决定是否新建） */
export function loadPersonaState(soulKey: string): PersonaState | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(personaKey(soulKey))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredState
    if (!parsed || parsed.version !== VERSION || !parsed.state) return null
    const state = parsed.state
    if (
      typeof state.updatedAt !== 'number' ||
      !state.mood ||
      !state.relationship ||
      !state.drives
    ) {
      return null
    }
    return state
  } catch {
    return null
  }
}

export function savePersonaState(soulKey: string, state: PersonaState): void {
  const store = storage()
  if (!store) return
  try {
    const payload: StoredState = { version: VERSION, state }
    store.setItem(personaKey(soulKey), JSON.stringify(payload))
  } catch {
    // 存储写满或被禁用时静默，不影响对话
  }
}

/**
 * 读取并推进到当前时刻。
 *
 * 关键点：应用关了几小时再打开，要先按真实经过的时间补算衰减，
 * 否则会「昨天很生气，今天打开还是原地生气」。
 */
export function syncPersonaState(
  soulKey: string,
  now: number = Date.now(),
): PersonaState {
  const stored = loadPersonaState(soulKey)
  const state = stored ? tick(stored, now) : createPersonaState({ now })
  savePersonaState(soulKey, state)
  return state
}

export function applyPersonaEvent(
  soulKey: string,
  event: PersonaEvent,
  now: number = Date.now(),
  intensity = 1,
): PersonaState {
  const state = syncPersonaState(soulKey, now)
  const next = applyEvent(state, event, now, intensity)
  savePersonaState(soulKey, next)
  return next
}

export function applyPersonaChat(
  soulKey: string,
  text: string,
  now: number = Date.now(),
): PersonaState {
  const state = syncPersonaState(soulKey, now)
  const next = applyChat(state, text, now)
  savePersonaState(soulKey, next)
  return next
}

/** 用模型自评更新状态（首选路径，失败时调用方退回 applyPersonaChat） */
export function applyPersonaAppraisal(
  soulKey: string,
  appraisal: Appraisal,
  now: number = Date.now(),
): PersonaState {
  const state = syncPersonaState(soulKey, now)
  const next = applyAppraisal(state, appraisal, now)
  savePersonaState(soulKey, next)
  return next
}

/**
 * 打开对话时调用：把状态推进到此刻，并让她对残留的负面情绪做一次认知重评。
 *
 * 这是「自动认知循环」最小的一块——不是等用户发消息才变化，
 * 而是每次打开就已经"过了一段时间、想通了一些事"。
 */
export function advancePersona(
  soulKey: string,
  now: number = Date.now(),
): { state: PersonaState; notes: string[] } {
  const stored = loadPersonaState(soulKey)
  const base = stored ?? createPersonaState({ now })
  const { state, notes } = reappraise(base, now)
  savePersonaState(soulKey, state)
  return { state, notes }
}

export function resetPersonaState(
  soulKey: string,
  now: number = Date.now(),
): PersonaState {
  const state = createPersonaState({ now })
  savePersonaState(soulKey, state)
  return state
}
