/**
 * 记忆之间的关联计算。
 *
 * 星海里的连线不能只连同域相邻的星——那样看着像分类图，不像「记忆」。
 * 这里在本地算相似度：同一件事、同一个人、同一种情绪，用词会重合，
 * 重合得越多连得越紧。不调模型、不联网，纯前端。
 *
 * 做法借自 3d-memory-sea 的思路：共享关键词打分、每点只留最强的几条、
 * 高频词（「今天」「用户」）要降权，否则会连成一片糊网。
 */

/** 中文里出现频率极高、区分度几乎为零的词，直接丢掉 */
const STOPWORDS = new Set([
  '的', '了', '是', '在', '我', '你', '他', '她', '它', '和', '与', '就', '都',
  '也', '很', '还', '有', '没有', '一个', '这个', '那个', '什么', '怎么', '因为',
  '所以', '但是', '然后', '现在', '今天', '昨天', '明天', '可以', '已经', '还是',
  '用户', '角色', '记忆', '一次', '一下', '一直', '时候', '如果', '不是', '就是',
])

export interface LinkableMemory {
  id: string
  text: string
  /** 归属脑区：同域给一点额外加权 */
  module?: string
  /** 创建时间：同一段时间里发生的事本来就是一段经历 */
  createdAt?: string | null
}

export interface MemoryLink {
  fromId: string
  toId: string
  /** 0–1，越大越相关 */
  score: number
}

/**
 * 分词。
 *
 * 优先用 Intl.Segmenter（Chromium 自带 ICU 中文分词，切出来是真词）；
 * 环境不支持时退回「二元字组」，中文按相邻两个字切，英文按单词切。
 */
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
      // 落到二元组
    }
  }

  const tokens: string[] = []
  const cjk = value.match(/[\u4e00-\u9fff]+/g) ?? []
  for (const run of cjk) {
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.push(run.slice(index, index + 2))
    }
  }
  for (const word of value.match(/[a-zA-Z0-9_]{2,}/g) ?? []) {
    tokens.push(word.toLowerCase())
  }
  return tokens
}

/**
 * 建关联。
 *
 * 1. 分词后按 IDF 加权：只在一两条记忆里出现的词更值钱。
 * 2. 用倒排表找候选，不两两比对，几百条记忆也是瞬时的。
 * 3. 每个点只保留最强的 maxLinks 条，低于 minScore 的丢弃。
 */
export function buildMemoryLinks(
  items: LinkableMemory[],
  options: { maxLinks?: number; minScore?: number } = {},
): MemoryLink[] {
  const maxLinks = options.maxLinks ?? 4
  const minScore = options.minScore ?? 0.12

  if (items.length < 2) return []

  const tokensById = new Map<string, string[]>()
  const documentFrequency = new Map<string, number>()

  for (const item of items) {
    const tokens = tokenize(item.text).filter(
      (token) => !STOPWORDS.has(token) && token.length >= 2,
    )
    // 同一段里重复出现的词只算一次，否则长文本会碾压短文本
    const unique = [...new Set(tokens)]
    tokensById.set(item.id, unique)
    for (const token of unique) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1)
    }
  }

  const total = items.length
  const weightOf = (token: string) =>
    Math.log(1 + total / (1 + (documentFrequency.get(token) ?? 0)))

  /** 向量归一化后再点积，长文本不会因为词多而占优 */
  const vectors = new Map<string, Map<string, number>>()
  for (const item of items) {
    const tokens = tokensById.get(item.id) ?? []
    const vector = new Map<string, number>()
    let norm = 0
    for (const token of tokens) {
      const weight = weightOf(token)
      vector.set(token, weight)
      norm += weight * weight
    }
    if (norm > 0) {
      const scale = 1 / Math.sqrt(norm)
      for (const [token, weight] of vector) vector.set(token, weight * scale)
    }
    vectors.set(item.id, vector)
  }

  /** 倒排表：词 → 出现在哪些记忆里 */
  const inverted = new Map<string, string[]>()
  for (const [id, vector] of vectors) {
    for (const token of vector.keys()) {
      const list = inverted.get(token) ?? []
      list.push(id)
      inverted.set(token, list)
    }
  }

  const moduleById = new Map(items.map((item) => [item.id, item.module]))

  /** 只累加「稀有词」重合，避免高频词把一切都连起来 */
  const scores = new Map<string, { a: string; b: string; score: number }>()
  for (const [token, ids] of inverted) {
    if (ids.length < 2 || ids.length > Math.max(12, total * 0.25)) continue
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i]
        const b = ids[j]
        const weightA = vectors.get(a)?.get(token) ?? 0
        const weightB = vectors.get(b)?.get(token) ?? 0
        if (weightA === 0 || weightB === 0) continue
        const key = a < b ? `${a}|${b}` : `${b}|${a}`
        const entry = scores.get(key) ?? { a, b, score: 0 }
        entry.score += weightA * weightB
        scores.set(key, entry)
      }
    }
  }

  // 同域加一点分：同一个脑区里的记忆本来就更容易被一起想起
  for (const entry of scores.values()) {
    const moduleA = moduleById.get(entry.a)
    if (moduleA && moduleA === moduleById.get(entry.b)) entry.score += 0.08
  }

  /** 每个点只留最强的几条，双向合并后再去重 */
  const best = new Map<string, Array<{ other: string; score: number }>>()
  for (const entry of scores.values()) {
    if (entry.score < minScore) continue
    for (const [self, other] of [
      [entry.a, entry.b],
      [entry.b, entry.a],
    ]) {
      const list = best.get(self) ?? []
      list.push({ other, score: entry.score })
      best.set(self, list)
    }
  }

  const links: MemoryLink[] = []
  const emitted = new Set<string>()
  const degree = new Map<string, number>()
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1)

  for (const [self, list] of best) {
    list.sort((left, right) => right.score - left.score)
    for (const { other, score } of list.slice(0, maxLinks)) {
      const key = self < other ? `${self}|${other}` : `${other}|${self}`
      if (emitted.has(key)) continue
      emitted.add(key)
      links.push({ fromId: self, toId: other, score: Math.min(1, score) })
      bump(self)
      bump(other)
    }
  }

  /*
   * 时间相邻：同一段时间里发生的事本来就是一段经历。
   * 按创建时间排序后，前后各连一条，权重固定但低于语义关联——
   * 画面上看，「说得像」的线更亮，「接连发生」的线更暗。
   */
  const timed = items
    .map((item) => ({
      id: item.id,
      at: item.createdAt ? Date.parse(item.createdAt) : NaN,
    }))
    .filter((item) => Number.isFinite(item.at))
    .sort((left, right) => left.at - right.at)

  const TIME_WINDOW_MS = 2 * 60 * 60 * 1000
  for (let index = 1; index < timed.length; index += 1) {
    const previous = timed[index - 1]
    const current = timed[index]
    if (current.at - previous.at > TIME_WINDOW_MS) continue
    const key =
      previous.id < current.id
        ? `${previous.id}|${current.id}`
        : `${current.id}|${previous.id}`
    if (emitted.has(key)) continue
    emitted.add(key)
    links.push({ fromId: previous.id, toId: current.id, score: 0.22 })
    bump(previous.id)
    bump(current.id)
  }

  /*
   * 兜底：不让任何一颗星孤零零漂着。
   * 先用它在分数表里的最佳对手（哪怕低于阈值），实在没有任何共同词，
   * 就找同脑区里最近的一条接上——同一个域的记忆本来就该在同一片星座里。
   */
  const byModule = new Map<string, string[]>()
  for (const item of items) {
    const key = item.module ?? '__none__'
    const list = byModule.get(key) ?? []
    list.push(item.id)
    byModule.set(key, list)
  }

  const bestFallback = new Map<string, { other: string; score: number }>()
  for (const entry of scores.values()) {
    for (const [self, other] of [
      [entry.a, entry.b],
      [entry.b, entry.a],
    ]) {
      const current = bestFallback.get(self)
      if (!current || entry.score > current.score) {
        bestFallback.set(self, { other, score: entry.score })
      }
    }
  }

  for (const item of items) {
    if ((degree.get(item.id) ?? 0) > 0) continue
    const fallback = bestFallback.get(item.id)
    const sibling = (byModule.get(item.module ?? '__none__') ?? []).find(
      (id) => id !== item.id && (degree.get(id) ?? 0) > 0,
    )
    const target = fallback?.other ?? sibling
    if (!target) continue
    const key = item.id < target ? `${item.id}|${target}` : `${target}|${item.id}`
    if (emitted.has(key)) continue
    emitted.add(key)
    links.push({
      fromId: item.id,
      toId: target,
      score: fallback?.score ?? 0.08,
    })
    bump(item.id)
    bump(target)
  }

  return links
}
