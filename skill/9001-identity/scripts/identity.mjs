#!/usr/bin/env node
/**
 * dsh-identity 的核心机制移植（0i0 skill 版）。
 *
 * 保留了原项目的四条铁律：
 *   1. 记忆带置信度：用户亲口 0.9 / 她自己推断 0.45 / 网上 0.4
 *   2. traits 证据制：≥3 次独立证据才 durable，单次只能是 tentative
 *   3. 判断可追溯：confirmedBy / refutedBy，改口和推翻都留痕
 *   4. 心情会回落：24 小时衰减一半，负面比正面留得久
 *
 * 与原项目一样，这里不承诺"像人"，只保证机制真实、可查、可纠正。
 * 状态全部存在本文件同级的 data/state.json，纯 Node，无第三方依赖。
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
/**
 * 状态目录放在项目外。
 *
 * 之前写在 skill/ 目录里，开发模式下 Vite 会监视项目目录，
 * 每次写文件都触发整页重载——发一条消息就白屏一次。
 */
const STATE_DIR =
  process.env.IDENTITY_STATE_DIR || join(homedir(), '.0i0', 'identity')
const STATE_PATH = join(STATE_DIR, 'state.json')

const DAY = 24 * 60 * 60 * 1000
const CONFIDENCE = { user: 0.9, self: 0.45, web: 0.4 }
const MAX_DURABLE = 12
const TRAIT_TTL = 90 * DAY
const CONSOLIDATE_AFTER = 7 * DAY

/* ───────────────────────── 状态读写 ───────────────────────── */

function emptyState() {
  return {
    version: 1,
    kernel: '',
    createdAt: new Date().toISOString(),
    traits: {},
    memories: {},
    judges: [],
    mood: {},
    moodUpdatedAt: null,
    seq: 1,
  }
}

function load() {
  if (!existsSync(STATE_PATH)) return emptyState()
  try {
    const raw = JSON.parse(readFileSync(STATE_PATH, 'utf8'))
    return { ...emptyState(), ...raw }
  } catch {
    return emptyState()
  }
}

/** 原子写：先写临时文件再改名，后台复盘和前台对话不会互相覆盖 */
function save(state) {
  mkdirSync(STATE_DIR, { recursive: true })
  const tmp = `${STATE_PATH}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, STATE_PATH)
  return state
}

const nextId = (state, prefix) => `${prefix}${String(state.seq++).padStart(4, '0')}`

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

/**
 * 中文没有空格，按标点切词切不出相似度。
 * 用二元组（bigram）近似：同一件事换个说法仍有大量重叠。
 */
function tokens(text) {
  const flat = String(text ?? '')
    .toLowerCase()
    .replace(/[\s，。！？、,.!?~～…；;：:（）()【】\[\]"'“”]/g, '')
  const out = new Set()
  const han = flat.replace(/[^\p{Script=Han}]/gu, '')
  for (let i = 0; i + 1 < han.length; i += 1) out.add(han.slice(i, i + 2))
  for (const word of flat.match(/[a-z0-9]{2,}/g) ?? []) out.add(word)
  return out
}

function similarity(a, b) {
  const A = tokens(a)
  const B = tokens(b)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const token of A) if (B.has(token)) hit += 1
  return hit / Math.min(A.size, B.size)
}

/* ───────────────────────── 记忆 ───────────────────────── */

function memoryList(state, peer) {
  const key = clean(peer) || 'default'
  const list = state.memories[key] ?? []
  // 按"置信度 × 新鲜度"排序：拿不准的旧事自然沉下去
  const now = Date.now()
  return list
    .filter((m) => m.status !== 'archived')
    .map((m) => {
      const ageDays = (now - Date.parse(m.at)) / DAY
      return { ...m, score: (Number(m.confidence) || 0.5) * Math.exp(-ageDays / 30) }
    })
    .sort((a, b) => b.score - a.score)
}

function remember(state, { peer, text, origin, confidence }) {
  const body = clean(text)
  if (!body) throw new Error('记忆内容不能为空')
  const key = clean(peer) || 'default'
  const list = (state.memories[key] ??= [])
  const value = confidence ?? CONFIDENCE[origin ?? 'self'] ?? 0.45

  // 去重：同一件事换个说法也合并，避免同一句话堆成十条
  for (const item of list) {
    if (similarity(item.text, body) >= 0.55) {
      item.hits = (item.hits ?? 1) + 1
      item.at = new Date().toISOString()
      item.confidence = Math.max(Number(item.confidence) || 0, value)
      return { merged: true, id: item.id, text: item.text }
    }
  }

  const item = {
    id: nextId(state, 'm'),
    text: body,
    origin: origin ?? 'self',
    confidence: value,
    at: new Date().toISOString(),
    hits: 1,
    status: 'active',
  }
  list.push(item)
  if (list.length > 500) list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).splice(0, list.length - 500)
  return { merged: false, id: item.id, text: item.text }
}

/** 7 天以上的旧事压成一条摘要，原话保留在 archived 里 */
function consolidate(state, peer) {
  const key = clean(peer) || 'default'
  const list = state.memories[key] ?? []
  const cutoff = Date.now() - CONSOLIDATE_AFTER * DAY
  const old = list.filter((m) => m.status === 'active' && Date.parse(m.at) < cutoff)
  if (old.length < 3) return { consolidated: 0 }

  const summary = old
    .slice(0, 12)
    .map((m) => m.text)
    .join('；')
  const item = {
    id: nextId(state, 'm'),
    text: `关于之前的旧事：${summary}`.slice(0, 400),
    origin: 'self',
    confidence: 0.5,
    at: new Date().toISOString(),
    hits: old.length,
    status: 'active',
    digest: true,
    from: old.map((m) => m.id),
  }
  for (const m of old) m.status = 'archived'
  list.push(item)
  return { consolidated: old.length, id: item.id }
}

/* ───────────────────────── traits ───────────────────────── */

const NEGATION = /不|没|勿|别(?!人|处|地|的)/
const SELF_MARK =
  /(我|本鱼)[^。！？]{0,8}(喜欢|习惯|讨厌|不会|总是|不爱|爱|怕|擅长|受不了|可以|不能|想|要)|(喜欢|讨厌|习惯|不爱|不会|总是)[^。！？]{0,8}(我|本鱼)/

function traitSimilar(a, b) {
  if (NEGATION.test(a) !== NEGATION.test(b)) return 0
  return similarity(a, b)
}

function recomputeTrait(trait, now = Date.now()) {
  const evidence = trait.evidence ?? []
  const independent = new Set(evidence.map((e) => e.ref ?? e.at)).size
  let status = 'tentative'
  // 铁律：≥3 次独立证据才 durable，纯情绪不算
  if (independent >= 3 && !trait.emotionalOnly) status = 'durable'
  if ((trait.refutedBy ?? []).length >= 2 && status === 'durable') status = 'tentative'
  if (trait.status === 'retired') status = 'retired'
  return {
    ...trait,
    hits: independent,
    confidence: clamp(0.3 + independent * 0.15 - (trait.refutedBy ?? []).length * 0.2, 0, 1),
    status,
    lastConfirmed: trait.lastConfirmed ?? new Date(now).toISOString(),
  }
}

function observeTrait(state, { text, ref, kind, by }) {
  const body = clean(text)
  if (!body) throw new Error('traits 内容不能为空')
  if ((kind ?? 'self-say') === 'self-say' && !SELF_MARK.test(body)) {
    return { ok: false, skipped: '不是自我描述' }
  }

  let hit = Object.values(state.traits).find(
    (t) => t.status !== 'retired' && traitSimilar(t.text, body) >= 0.75,
  )
  let created = false
  if (!hit) {
    hit = {
      id: nextId(state, 't'),
      text: body.slice(0, 80),
      kind: kind ?? 'self-say',
      status: 'tentative',
      evidence: [],
      confirmedBy: [],
      refutedBy: [],
      firstAt: new Date().toISOString(),
      lastConfirmed: new Date().toISOString(),
      emotionalOnly: /^(好难过|好开心|烦|累|气死)/.test(body),
    }
    created = true
  }
  if (!hit.evidence.some((e) => e.ref === ref && ref)) {
    hit.evidence.push({ ref, by: by ?? 'self', kind: kind ?? 'self-say', at: new Date().toISOString() })
  }
  hit = recomputeTrait(hit)
  state.traits[hit.id] = hit
  enforceDurableCap(state)
  return { ok: true, id: hit.id, status: hit.status, hits: hit.hits, created }
}

function enforceDurableCap(state) {
  const durables = Object.values(state.traits).filter((t) => t.status === 'durable')
  if (durables.length <= MAX_DURABLE) return
  durables
    .sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0))
    .slice(MAX_DURABLE)
    .forEach((t) => {
      state.traits[t.id] = { ...t, status: 'tentative', demotedBy: 'cap' }
    })
}

function expireTraits(state, now = Date.now()) {
  let changed = 0
  for (const [id, t] of Object.entries(state.traits)) {
    if (t.status !== 'tentative') continue
    if (now - Date.parse(t.firstAt) > TRAIT_TTL) {
      state.traits[id] = { ...t, status: 'retired', retiredReason: '90 天未确认' }
      changed++
    }
  }
  return changed
}

/* ───────────────────────── 判断卡 ───────────────────────── */

function addJudge(state, { text, confidence, peer }) {
  const card = {
    id: nextId(state, 'j'),
    text: clean(text).slice(0, 200),
    peer: clean(peer) || 'default',
    confidence: confidence ?? 0.45,
    at: new Date().toISOString(),
    confirmedBy: [],
    refutedBy: [],
    status: 'open',
  }
  state.judges.push(card)
  if (state.judges.length > 300) state.judges.splice(0, state.judges.length - 300)
  return card
}

function updateJudge(state, { id, kind, ref, reason }) {
  const card = state.judges.find((j) => j.id === id)
  if (!card) throw new Error(`没有判断卡 ${id}`)
  if (kind === 'confirm') {
    card.confirmedBy.push({ ref: ref ?? 'user', at: new Date().toISOString() })
    card.status = 'confirmed'
  } else {
    card.refutedBy.push({ ref: ref ?? 'user', reason: reason ?? '改口', at: new Date().toISOString() })
    card.status = card.refutedBy.length >= 2 ? 'overturned' : 'refuted'
  }
  return card
}

/* ───────────────────────── 心情 ───────────────────────── */

const MOOD_KEYS = ['喜', '怒', '哀', '惧', '惊', '恶', '欲', 'trust', 'energy']

function decayMood(state, now = Date.now()) {
  if (!state.moodUpdatedAt) return
  const hours = (now - Date.parse(state.moodUpdatedAt)) / 3_600_000
  if (hours <= 0) return
  // 24 小时回落一半；负面比正面留得久（0.55 vs 0.5）
  for (const key of Object.keys(state.mood)) {
    const negative = ['怒', '哀', '惧', '恶'].includes(key)
    const halfLife = negative ? 0.55 : 0.5
    const factor = Math.pow(halfLife, hours / 24)
    state.mood[key] = clamp(Number(state.mood[key]) * factor, 0, 1)
  }
  state.moodUpdatedAt = new Date(now).toISOString()
}

function setMood(state, { key, value }) {
  decayMood(state)
  if (!MOOD_KEYS.includes(key)) throw new Error(`心情只能是：${MOOD_KEYS.join(' / ')}`)
  state.mood[key] = clamp(Number(value), 0, 1)
  state.moodUpdatedAt = new Date().toISOString()
  return state.mood
}

/* ───────────────────────── 注入 ───────────────────────── */

function injectBlock(state) {
  const lines = []
  if (state.kernel) lines.push(state.kernel)

  const durable = Object.values(state.traits).filter((t) => t.status === 'durable')
  if (durable.length) {
    lines.push('', '【我是谁（有证据的部分）】')
    for (const t of durable.slice(0, 5)) lines.push(`· ${t.text}`)
  }

  const mood = state.mood
  const strong = Object.entries(mood)
    .filter(([, v]) => Number(v) >= 0.55)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 3)
  if (strong.length) {
    lines.push('', '【此刻】' + strong.map(([k, v]) => `${k} ${(Number(v) * 100).toFixed(0)}%`).join('，'))
  }

  const open = state.judges.filter((j) => j.status === 'open').slice(-3)
  if (open.length) {
    lines.push('', '【还没被确认的判断】')
    for (const j of open) lines.push(`· ${j.text}（置信 ${(j.confidence * 100).toFixed(0)}%）`)
  }

  return lines.join('\n')
}

/* ───────────────────────── CLI ───────────────────────── */

function parseArgv(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) {
        args[key] = true
      } else {
        args[key] = next
        i++
      }
    } else {
      args._.push(token)
    }
  }
  return args
}

const COMMANDS = {
  init(args) {
    const state = load()
    if (args.kernel) state.kernel = String(args.kernel)
    save(state)
    return { ok: true, path: STATE_PATH }
  },

  remember(args) {
    const state = load()
    const result = remember(state, {
      peer: args.peer,
      text: args.text,
      origin: args.origin,
      confidence: args.confidence ? Number(args.confidence) : undefined,
    })
    save(state)
    return result
  },

  recall(args) {
    const state = load()
    decayMood(state)
    save(state)
    const list = memoryList(state, args.peer).slice(0, Number(args.limit) || 8)
    return { ok: true, memories: list.map(({ id, text, confidence, origin, at }) => ({ id, text, confidence, origin, at })) }
  },

  trait(args) {
    const state = load()
    const [action, ...rest] = args._
    if (action === 'observe') {
      const result = observeTrait(state, { text: args.text ?? rest.join(' '), ref: args.ref, kind: args.kind })
      save(state)
      return result
    }
    if (action === 'confirm' || action === 'refute') {
      const trait = state.traits[args.id]
      if (!trait) throw new Error(`没有 traits ${args.id}`)
      const list = action === 'confirm' ? trait.confirmedBy : trait.refutedBy
      list.push({ ref: args.ref ?? 'user', at: new Date().toISOString(), ...(args.reason ? { reason: args.reason } : {}) })
      if (action === 'confirm') trait.lastConfirmed = new Date().toISOString()
      state.traits[args.id] = recomputeTrait(trait)
      save(state)
      return { ok: true, trait: state.traits[args.id] }
    }
    if (action === 'list') {
      return {
        ok: true,
        traits: Object.values(state.traits)
          .filter((t) => (args.status ? t.status === args.status : t.status !== 'retired'))
          .sort((a, b) => (b.status === 'durable' ? 1 : 0) - (a.status === 'durable' ? 1 : 0)),
      }
    }
    throw new Error('trait 支持：observe / confirm / refute / list')
  },

  judge(args) {
    const state = load()
    const [action] = args._
    if (action === 'add') {
      const card = addJudge(state, { text: args.text, confidence: args.confidence ? Number(args.confidence) : undefined, peer: args.peer })
      save(state)
      return { ok: true, card }
    }
    if (action === 'confirm') return (save(state), { ok: true, card: updateJudge(state, { id: args.id, kind: 'confirm', ref: args.ref }) })
    if (action === 'refute') return (save(state), { ok: true, card: updateJudge(state, { id: args.id, kind: 'refute', ref: args.ref, reason: args.reason }) })
    if (action === 'list') return { ok: true, cards: state.judges.slice(-20) }
    throw new Error('judge 支持：add / confirm / refute / list')
  },

  mood(args) {
    const state = load()
    const [action, key, value] = args._
    if (action === 'set') {
      const mood = setMood(state, { key, value: Number(value) })
      save(state)
      return { ok: true, mood }
    }
    decayMood(state)
    save(state)
    return { ok: true, mood: state.mood }
  },

  consolidate(args) {
    const state = load()
    const result = consolidate(state, args.peer)
    save(state)
    return result
  },

  sweep() {
    const state = load()
    const expired = expireTraits(state)
    const mood = (decayMood(state), state.mood)
    save(state)
    return { ok: true, expiredTraits: expired, mood }
  },

  inject() {
    const state = load()
    decayMood(state)
    save(state)
    return { ok: true, block: injectBlock(state) }
  },
}

try {
  const args = parseArgv(process.argv.slice(2))
  const command = args._.shift()
  const handler = COMMANDS[command]
  if (!handler) {
    console.log(JSON.stringify({ ok: false, error: `未知命令：${command ?? '(空)'}`, commands: Object.keys(COMMANDS) }, null, 2))
    process.exit(2)
  }
  const result = handler(args)
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }, null, 2))
  process.exit(1)
}
