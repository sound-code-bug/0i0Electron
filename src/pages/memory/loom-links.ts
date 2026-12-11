import type { LoomMemory } from './loom-model'

/**
 * 记忆之间的连线。
 *
 * 一块布上没有孤立的针脚：要么说得像（共用词），要么发生在同一段对话里，
 * 要么前后脚落下，要么是同一种情绪。这里在本地把这四种证据算出来，
 * 不调模型、不联网；用户再手工加线、剪线、调松紧，都存在本机。
 */

export type LinkKind = 'word' | 'scene' | 'emotion' | 'time' | 'manual'

export interface LoomLink {
  from: string
  to: string
  kind: LinkKind
  /** 0–1，越大线越粗 */
  score: number
  /** 为什么会连上：共用的词，展示给用户看 */
  reasons: string[]
  source: 'derived' | 'manual'
}

export interface ManualLink {
  from: string
  to: string
  score: number
}

/** 用户在这一页做过的所有改动：手牵的线、剪断的线、调过的松紧 */
export interface RelationEdits {
  manual: ManualLink[]
  cuts: string[]
  tension: Record<string, number>
}

export const EMPTY_EDITS: RelationEdits = { manual: [], cuts: [], tension: {} }

export function linkKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** 中文里区分度几乎为零、连起来只会糊成一片的词 */
const STOPWORDS = new Set([
  '的', '了', '是', '在', '我', '你', '他', '她', '它', '和', '与', '就', '都', '也', '很',
  '还', '有', '没有', '一个', '这个', '那个', '什么', '怎么', '因为', '所以', '但是',
  '然后', '现在', '今天', '昨天', '明天', '可以', '已经', '还是', '用户', '角色', '记忆',
  '一次', '一下', '一直', '时候', '如果', '不是', '就是', '这段', '这时', '自己', '觉得',
  '表示', '并且', '把', '被', '又', '再', '让', '对', '着', '得', '地', '这', '那', '不',
])

function tokenize(text: string): string[] {
  const value = String(text ?? '').trim()
  if (!value) return []

  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        options?: { granularity?: 'word' | 'grapheme' },
      ) => { segment: (input: string) => Iterable<{ segment: string; isWordLike?: boolean }> }
    }
  ).Segmenter

  if (Segmenter) {
    try {
      const segmenter = new Segmenter('zh-Hans', { granularity: 'word' })
      const tokens: string[] = []
      for (const piece of segmenter.segment(value)) {
        if (piece.isWordLike === false) continue
        const token = piece.segment.trim().toLowerCase()
        if (token.length >= 2) tokens.push(token)
      }
      if (tokens.length > 0) return tokens
    } catch {
      // 环境不支持时退回二元字组
    }
  }

  const tokens: string[] = []
  for (const run of value.match(/[\u4e00-\u9fff]+/g) ?? []) {
    for (let index = 0; index + 2 <= run.length; index += 1) {
      tokens.push(run.slice(index, index + 2))
    }
  }
  for (const word of value.match(/[a-zA-Z0-9_]{2,}/g) ?? []) {
    tokens.push(word.toLowerCase())
  }
  return tokens
}

function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  if (!year || !month || !date) return NaN
  return Date.UTC(year, month - 1, date) / 86_400_000
}

/** 每枚针脚最多留几根最紧的线；再多画面就成一片糊网 */
const MAX_LINKS_PER_NODE = 3
const MIN_SCORE = 0.16
/** 前后脚发生的窗口 */
const ADJACENT_WINDOW_MS = 90 * 60 * 1000

interface Draft {
  a: string
  b: string
  text: number
  scene: number
  emotion: number
  soft: number
  words: string[]
}

export function deriveLoomLinks(items: LoomMemory[]): LoomLink[] {
  if (items.length < 2) return []

  const tokensById = new Map<string, string[]>()
  const documentFrequency = new Map<string, number>()

  for (const item of items) {
    const unique = [
      ...new Set(
        tokenize(item.content).filter((token) => token.length >= 2 && !STOPWORDS.has(token)),
      ),
    ]
    tokensById.set(item.id, unique)
    for (const token of unique) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1)
    }
  }

  const total = items.length
  const vectors = new Map<string, Map<string, number>>()
  for (const item of items) {
    const vector = new Map<string, number>()
    let norm = 0
    for (const token of tokensById.get(item.id) ?? []) {
      const weight = Math.log(1 + total / (1 + (documentFrequency.get(token) ?? 0)))
      vector.set(token, weight)
      norm += weight * weight
    }
    if (norm > 0) {
      const scale = 1 / Math.sqrt(norm)
      for (const [token, weight] of vector) vector.set(token, weight * scale)
    }
    vectors.set(item.id, vector)
  }

  const inverted = new Map<string, string[]>()
  for (const [id, vector] of vectors) {
    for (const token of vector.keys()) {
      const list = inverted.get(token) ?? []
      list.push(id)
      inverted.set(token, list)
    }
  }

  const drafts = new Map<string, Draft>()
  const touch = (a: string, b: string): Draft => {
    const key = linkKey(a, b)
    const existing = drafts.get(key)
    if (existing) return existing
    const draft: Draft = { a, b, text: 0, scene: 0, emotion: 0, soft: 0, words: [] }
    drafts.set(key, draft)
    return draft
  }

  for (const [token, ids] of inverted) {
    // 只算稀有词的重合：高频词一出现就会把整块布连成一片
    if (ids.length < 2 || ids.length > Math.max(12, total * 0.28)) continue
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i]
        const b = ids[j]
        const weightA = vectors.get(a)?.get(token) ?? 0
        const weightB = vectors.get(b)?.get(token) ?? 0
        if (!weightA || !weightB) continue
        const draft = touch(a, b)
        draft.text += weightA * weightB
        if (draft.words.length < 4 && !draft.words.includes(token)) draft.words.push(token)
      }
    }
  }

  /** 同一段对话里落下的针脚，本身就是一件事的不同侧面 */
  const byConversation = new Map<string, string[]>()
  const byEmotion = new Map<string, string[]>()
  const byModule = new Map<string, string[]>()
  const byDay = new Map<string, string[]>()
  const pushTo = (map: Map<string, string[]>, key: string, id: string) => {
    if (!key) return
    const list = map.get(key) ?? []
    list.push(id)
    map.set(key, list)
  }
  for (const item of items) {
    pushTo(byConversation, item.conversation, item.id)
    pushTo(byEmotion, item.emotion, item.id)
    pushTo(byModule, item.module, item.id)
    pushTo(byDay, item.day, item.id)
  }

  const addChain = (
    map: Map<string, string[]>,
    field: 'scene' | 'emotion' | 'soft',
    weight: number,
    maxGroup: number,
  ) => {
    for (const ids of map.values()) {
      if (ids.length < 2 || ids.length > maxGroup) continue
      for (let index = 0; index + 1 < ids.length; index += 1) {
        const draft = touch(ids[index], ids[index + 1])
        draft[field] += weight
      }
    }
  }
  addChain(byConversation, 'scene', 0.34, 60)
  addChain(byEmotion, 'emotion', 0.1, 14)
  addChain(byModule, 'soft', 0.03, 80)
  addChain(byDay, 'soft', 0.05, 40)

  const candidates: LoomLink[] = []
  for (const draft of drafts.values()) {
    const score = draft.text + draft.scene + draft.emotion + draft.soft
    if (score < MIN_SCORE) continue
    let kind: LinkKind = draft.text > 0 ? 'word' : 'emotion'
    if (draft.scene > 0 && draft.text * 1.6 < draft.scene) kind = 'scene'
    else if (draft.emotion > 0.08 && draft.text < 0.05) kind = 'emotion'
    candidates.push({
      from: draft.a,
      to: draft.b,
      kind,
      score: Math.min(1, score),
      reasons: draft.words.slice(0, 2),
      source: 'derived',
    })
  }

  const best = new Map<string, LoomLink[]>()
  for (const link of candidates) {
    for (const self of [link.from, link.to]) {
      const list = best.get(self) ?? []
      list.push(link)
      best.set(self, list)
    }
  }

  const links = new Map<string, LoomLink>()
  for (const list of best.values()) {
    list.sort((left, right) => right.score - left.score)
    for (const link of list.slice(0, MAX_LINKS_PER_NODE)) {
      const key = linkKey(link.from, link.to)
      if (links.has(key)) continue
      links.set(key, link)
    }
  }

  // 前后脚发生的两件事，本来就该挨着
  const timeline = [...items].sort(
    (left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt),
  )
  for (let index = 1; index < timeline.length; index += 1) {
    const previous = timeline[index - 1]
    const current = timeline[index]
    const gap = Date.parse(current.createdAt) - Date.parse(previous.createdAt)
    if (!Number.isFinite(gap) || gap < 0 || gap > ADJACENT_WINDOW_MS) continue
    const key = linkKey(previous.id, current.id)
    if (links.has(key)) continue
    links.set(key, {
      from: previous.id,
      to: current.id,
      kind: 'time',
      score: 0.22,
      reasons: [],
      source: 'derived',
    })
  }

  // 兜底：不让任何一枚针脚孤零零地挂在布上
  const degree = new Map<string, number>()
  for (const link of links.values()) {
    degree.set(link.from, (degree.get(link.from) ?? 0) + 1)
    degree.set(link.to, (degree.get(link.to) ?? 0) + 1)
  }
  for (const item of items) {
    if (degree.get(item.id)) continue
    const sibling =
      items.find((other) => other.id !== item.id && other.module === item.module) ??
      items.find((other) => other.id !== item.id)
    if (!sibling) continue
    const key = linkKey(item.id, sibling.id)
    if (links.has(key)) continue
    links.set(key, {
      from: item.id,
      to: sibling.id,
      kind: 'time',
      score: 0.12,
      reasons: [],
      source: 'derived',
    })
    degree.set(item.id, 1)
    degree.set(sibling.id, (degree.get(sibling.id) ?? 0) + 1)
  }

  return [...links.values()]
}

/** 把用户改过的线合进推导结果：剪断的不再出现，手牵的补上，调过松紧的换分数 */
export function applyEdits(links: LoomLink[], edits: RelationEdits): LoomLink[] {
  const cut = new Set(edits.cuts)
  const merged = new Map<string, LoomLink>()

  for (const link of links) {
    const key = linkKey(link.from, link.to)
    if (cut.has(key)) continue
    merged.set(key, link)
  }

  for (const manual of edits.manual) {
    const key = linkKey(manual.from, manual.to)
    if (cut.has(key) || merged.has(key)) continue
    merged.set(key, {
      from: manual.from,
      to: manual.to,
      kind: 'manual',
      score: Math.min(1, Math.max(0.1, manual.score)),
      reasons: [],
      source: 'manual',
    })
  }

  return [...merged.entries()].map(([key, link]) => {
    const tension = edits.tension[key]
    return tension === undefined ? link : { ...link, score: tension }
  })
}

export function addManualLink(edits: RelationEdits, from: string, to: string): RelationEdits {
  const key = linkKey(from, to)
  return {
    manual: [
      ...edits.manual.filter((item) => linkKey(item.from, item.to) !== key),
      { from, to, score: 0.6 },
    ],
    cuts: edits.cuts.filter((item) => item !== key),
    tension: edits.tension,
  }
}

export function cutLink(edits: RelationEdits, key: string): RelationEdits {
  const tension = { ...edits.tension }
  delete tension[key]
  return {
    manual: edits.manual.filter((item) => linkKey(item.from, item.to) !== key),
    cuts: edits.cuts.includes(key) ? edits.cuts : [...edits.cuts, key],
    tension,
  }
}

export function setLinkTension(edits: RelationEdits, key: string, score: number): RelationEdits {
  return {
    ...edits,
    tension: { ...edits.tension, [key]: Math.min(1, Math.max(0.1, score)) },
  }
}

export function degreeOf(links: LoomLink[]): Map<string, number> {
  const degree = new Map<string, number>()
  for (const link of links) {
    degree.set(link.from, (degree.get(link.from) ?? 0) + 1)
    degree.set(link.to, (degree.get(link.to) ?? 0) + 1)
  }
  return degree
}

function sanitize(raw: unknown): RelationEdits {
  if (!raw || typeof raw !== 'object') return EMPTY_EDITS
  const value = raw as Partial<RelationEdits>
  const manual = Array.isArray(value.manual)
    ? value.manual
        .filter(
          (item): item is ManualLink =>
            !!item && typeof item.from === 'string' && typeof item.to === 'string',
        )
        .map((item) => ({
          from: item.from,
          to: item.to,
          score: Number(item.score) || 0.6,
        }))
    : []
  const cuts = Array.isArray(value.cuts)
    ? value.cuts.filter((item): item is string => typeof item === 'string')
    : []
  const tension: Record<string, number> = {}
  if (value.tension && typeof value.tension === 'object') {
    for (const [key, score] of Object.entries(value.tension)) {
      if (typeof score === 'number' && Number.isFinite(score)) tension[key] = score
    }
  }
  return { manual, cuts, tension }
}

export function loadEdits(storageKey: string): RelationEdits {
  if (typeof window === 'undefined') return EMPTY_EDITS
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return EMPTY_EDITS
    return sanitize(JSON.parse(raw))
  } catch {
    return EMPTY_EDITS
  }
}

export function saveEdits(storageKey: string, edits: RelationEdits): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(edits))
  } catch {
    // 隐私模式下写不进去，页面照常用，只是刷新后改动会丢
  }
}
