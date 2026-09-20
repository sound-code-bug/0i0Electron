/**
 * Hermes 记忆系统 — 类型定义。
 *
 * 与 Hermes 风格一致：自动从对话中提炼关键事实，去重合并，仅保留长期价值的信息。
 * 存储为原子化的短句事实，不做自动过期，仅支持人工清理。
 */

/** 事实条目：原子化知识单元 */
export interface HermesFact {
  /** 唯一标识（SHA-1 前 8 位） */
  id: string
  /** 事实内容（简洁短句，如 "用户住在北京"） */
  content: string
  /** 事实分类 */
  category: FactCategory
  /** 来源对话 UUID（trace 用） */
  sourceConversationUuid?: string
  /** 置信度 0-1（提取时估算） */
  confidence: number
  /** 创建时间 ISO */
  createdAt: string
  /** 最后更新时间 ISO */
  updatedAt: string
  /** 被合并/引用的次数（热度） */
  referenceCount: number
}

/** 事实分类 */
export type FactCategory =
  | 'identity'   // 身份信息：姓名、年龄、职业
  | 'preference' // 偏好：喜欢/不喜欢的东西
  | 'relationship' // 关系：与其他人/角色的关系
  | 'decision'   // 决策/计划：用户做出的决定
  | 'knowledge'  // 知识：用户提及的事实性知识
  | 'event'      // 事件：用户经历或提及的事件

/** 事实分类的标签与权重（用于排序和过滤） */
export const FACT_CATEGORY_META: Record<FactCategory, { label: string; weight: number }> = {
  identity: { label: '身份', weight: 10 },
  preference: { label: '偏好', weight: 8 },
  decision: { label: '决策', weight: 7 },
  relationship: { label: '关系', weight: 6 },
  event: { label: '事件', weight: 4 },
  knowledge: { label: '知识', weight: 3 },
}

/** 提取结果：一次对话提炼出的事实集合 */
export interface ExtractionResult {
  /** 新事实（之前不存在） */
  added: HermesFact[]
  /** 已合并到已有事实的（已有事实被更新） */
  merged: HermesFact[]
  /** 因置信度不足被丢弃的候选 */
  discarded: string[]
  /** 因与已有事实重复被跳过的 */
  skipped: string[]
}

/** Hermes 记忆存储快照 */
export interface HermesSnapshot {
  version: 1
  updatedAt: string
  facts: HermesFact[]
}
