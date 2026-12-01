/**
 * Hermes 记忆引擎 — 核心事实提取、去重、合并算法。
 *
 * 设计原则：
 * - 事实提取由 LLM 完成（调后端 /client/extract-facts），不创建会话不扣积分
 * - 字符串相似度做去重（Dice 系数）
 * - 原子化短句存储，每条 < 80 字符
 */

import type { HermesFact, FactCategory, ExtractionResult } from './types'
import { FACT_CATEGORY_META } from './types'
import { clientFetch } from '@/services/api/index'
import { resolveApiBaseURL } from '@/utils/request'

// ==================== 工具函数 ====================

/** 生成短 ID（时间戳 + 随机，8 位 hex） */
function shortId(): string {
  return (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).slice(0, 8)
}

/** 规范化文本：去多余空格、全角转半角、统一标点 */
function normalize(text: string): string {
  return text
    .replace(/[\u3000]/g, ' ')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[！]/g, '!')
    .replace(/[？]/g, '?')
    .replace(/[，]/g, ',')
    .replace(/[；]/g, ';')
    .replace(/[：]/g, ':')
    .replace(/[（）。]/g, (m) => m === '（' ? '(' : m === '）' ? ')' : '.')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 截断过长文本，保留完整句子 */
function truncateFact(text: string, maxLen = 80): string {
  if (text.length <= maxLen) return text
  const truncated = text.slice(0, maxLen)
  const lastPunct = Math.max(
    truncated.lastIndexOf('。'),
    truncated.lastIndexOf('.'),
    truncated.lastIndexOf('！'),
    truncated.lastIndexOf('?'),
    truncated.lastIndexOf('\n'),
  )
  if (lastPunct > maxLen * 0.5) return truncated.slice(0, lastPunct + 1)
  return truncated + '…'
}

// ==================== 字符串相似度 ====================

/** N-gram 集合（字符级 bigram + trigram） */
function ngrams(text: string): Set<string> {
  const set = new Set<string>()
  for (let i = 0; i < text.length - 1; i++) {
    set.add(text.slice(i, i + 2))
  }
  for (let i = 0; i < text.length - 2; i++) {
    set.add(text.slice(i, i + 3))
  }
  return set
}

/** Dice 相似度（0-1） */
function diceSimilarity(a: string, b: string): number {
  const ga = ngrams(a)
  const gb = ngrams(b)
  if (ga.size === 0 || gb.size === 0) return 0
  let intersection = 0
  for (const g of ga) {
    if (gb.has(g)) intersection++
  }
  return (2 * intersection) / (ga.size + gb.size)
}

/** 判断两段文本是否为同一事实 */
export function isSameFact(a: string, b: string, threshold = 0.68): boolean {
  const na = normalize(a)
  const nb = normalize(b)
  if (na === nb) return true
  const shorter = na.length < nb.length ? na : nb
  const longer = na.length < nb.length ? nb : na
  if (longer.includes(shorter) && shorter.length > 3) return true
  return diceSimilarity(na, nb) >= threshold
}

// ==================== LLM 事实提取 ====================

const API_BASE_URL = resolveApiBaseURL()

/**
 * 最近一次 LLM 事实提取是否失败。
 *
 * llmExtractFacts 内部吞掉了所有错误并返回空数组（不能抛，否则会打断
 * processConversation 的合并流程）。这让调用方无法区分「本轮没有事实」
 * 和「后端挂了」。队列的退避逻辑需要这个区分：连续失败才退避，正常
 * 空结果不退避。模块级布尔就够了，不需要每次调用的返回值。
 */
export let lastExtractionFailed = false

/** 供 queue.drain 读取最近一次提取是否失败（每次 drain 结束后重置） */
export function consumeExtractionFailure(): boolean {
  const failed = lastExtractionFailed
  lastExtractionFailed = false
  return failed
}

const VALID_CATEGORIES = new Set<FactCategory>([
  'identity', 'preference', 'relationship', 'decision', 'knowledge', 'event',
])

/**
 * 调用 LLM 从对话文本中提取事实。
 * 返回格式与旧正则版一致，供 mergeFacts 消费。
 */
async function llmExtractFacts(
  text: string,
): Promise<{ content: string; category: FactCategory; confidence: number }[]> {
  try {
    const response = await clientFetch(API_BASE_URL + '/client/extract-facts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: text.slice(0, 3000) }),
    })

    if (!response.ok) {
      console.warn('[Hermes] LLM 提取请求失败:', response.status)
      lastExtractionFailed = true
      return []
    }

    const data = await response.json()
    const facts = data?.data?.facts ?? []
    const parsed = facts as Array<{ fact?: string; content?: string; category?: string }>
    if (!Array.isArray(parsed)) return []

    return parsed
      .filter((item) => {
        const text = (item.fact ?? item.content ?? '').trim()
        return text.length >= 4 && text.length <= 80
      })
      .map((item) => {
        const content = truncateFact((item.fact ?? item.content ?? '').trim())
        const rawCat = (item.category ?? 'knowledge').trim().toLowerCase() as FactCategory
        const category: FactCategory = VALID_CATEGORIES.has(rawCat) ? rawCat : 'knowledge'
        return { content, category, confidence: 0.85 }
      })
  } catch (error) {
    console.warn('[Hermes] LLM 事实提取失败:', error)
    lastExtractionFailed = true
    return []
  }
}

// ==================== 核心引擎 ====================

export class HermesEngine {
  /**
   * 从对话文本中提取候选事实（LLM 驱动）。
   */
  async extractFacts(text: string): Promise<{ content: string; category: FactCategory; confidence: number }[]> {
    return llmExtractFacts(text)
  }

  /**
   * 将候选事实合并到已有事实集中。
   */
  mergeFacts(
    candidates: { content: string; category: FactCategory; confidence: number }[],
    existing: HermesFact[],
    sourceUuid?: string,
  ): ExtractionResult {
    const now = new Date().toISOString()
    const result: ExtractionResult = { added: [], merged: [], discarded: [], skipped: [] }

    for (const cand of candidates) {
      if (cand.confidence < 0.6) {
        result.discarded.push(cand.content)
        continue
      }

      let matched: HermesFact | null = null
      for (const fact of existing) {
        if (isSameFact(cand.content, fact.content)) {
          matched = fact
          break
        }
      }

      if (matched) {
        matched.updatedAt = now
        matched.referenceCount++
        if (cand.confidence > matched.confidence) {
          matched.content = cand.content
          matched.confidence = cand.confidence
        }
        result.merged.push(matched)
      } else {
        const newFact: HermesFact = {
          id: shortId(),
          content: cand.content,
          category: cand.category,
          sourceConversationUuid: sourceUuid,
          confidence: cand.confidence,
          createdAt: now,
          updatedAt: now,
          referenceCount: 1,
        }
        result.added.push(newFact)
        existing.push(newFact)
      }
    }

    return result
  }

  /**
   * 一站式处理：从对话文本中提取事实并合并。
   */
  async processConversation(
    text: string,
    existing: HermesFact[],
    sourceUuid?: string,
  ): Promise<ExtractionResult> {
    const candidates = await this.extractFacts(text)
    return this.mergeFacts(candidates, existing, sourceUuid)
  }

  /**
   * 合并两个已有事实（去重时用）。
   */
  mergeTwoFacts(kept: HermesFact, removed: HermesFact): HermesFact {
    kept.content = kept.content.length >= removed.content.length ? kept.content : removed.content
    kept.confidence = Math.max(kept.confidence, removed.confidence)
    kept.referenceCount += removed.referenceCount
    kept.updatedAt = new Date().toISOString()
    const keptWeight = FACT_CATEGORY_META[kept.category]?.weight ?? 0
    const removedWeight = FACT_CATEGORY_META[removed.category]?.weight ?? 0
    if (removedWeight > keptWeight) {
      kept.category = removed.category
    }
    return kept
  }
}

/** 默认导出单例 */
export const hermesEngine = new HermesEngine()
