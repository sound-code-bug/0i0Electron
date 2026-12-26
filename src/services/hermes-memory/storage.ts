/**
 * Hermes 记忆存储层。
 *
 * 存储策略：
 * - 主存储：本地系统文件（通过 settings-storage IPC → userData/hermes-memories.json）
 * - 同步备份：后端 API（/client/hermes-memory，静默同步，失败不影响本地）
 * - 降级方案：无 Electron 环境时使用 localStorage
 */

import type { HermesFact, HermesSnapshot, ExtractionResult } from './types'
import { hermesEngine, isSameFact } from './engine'
import { FACT_CATEGORY_META } from './types'
import { clientFetch } from '@/services/api/index'
import { resolveApiBaseURL } from '@/utils/request'
import { useAuthStore } from '@/stores/authStore'

/**
 * 本地存储键前缀（独立于旧记忆系统，不与 memories.json 冲突）。
 * 记忆按用户隔离：`hermes-facts:<uid>`；未登录 / uid 未知时落到 `hermes-facts:anon`
 * 且不做后端同步，避免把一个账号的记忆写到另一个账号。
 */
const STORAGE_KEY_PREFIX = 'hermes-facts'
/** 无 uid（未登录 / 用户信息未就绪）时使用的匿名隔离桶 */
const ANON_UID = 'anon'
/** 后端 API 路径 */
const API_BASE = '/client/hermes-memory'
/** API 基地址：Web 走同源 /Api，Electron 自动使用正式域名。 */
const API_BASE_URL = resolveApiBaseURL()

/** 当前用户 uid；读不到时回落到 anon。 */
function currentHermesUid(): string {
  try {
    const uid = String(useAuthStore.getState().userInfo?.uid ?? '').trim()
    return uid || ANON_UID
  } catch {
    return ANON_UID
  }
}

/** 当前 uid 对应的本地存储键 */
function storageKeyFor(uid: string): string {
  return `${STORAGE_KEY_PREFIX}:${uid || ANON_UID}`
}

// ==================== 本地存储 ====================

/** 读取指定用户桶的本地快照 */
async function loadLocal(uid: string): Promise<HermesSnapshot> {
  try {
    const raw = localStorage.getItem(storageKeyFor(uid))
    if (raw) {
      const parsed = JSON.parse(raw) as HermesSnapshot
      if (parsed.facts && Array.isArray(parsed.facts)) {
        // 历史数据可能含被污染的 referenceCount（Infinity 序列化后为 null）
        parsed.facts = parsed.facts.map(sanitizeFact)
        return parsed
      }
    }
  } catch { /* ignore */ }
  return { version: 1, updatedAt: new Date().toISOString(), facts: [] }
}

/** 事实数量上限：超出后按「热度 + 分类权重 + 时间」淘汰，防止快照无限膨胀 */
const MAX_FACTS = 800

/** 修正非有限的 referenceCount / confidence（历史污染数据会出现 Infinity → null） */
function sanitizeFact(fact: HermesFact): HermesFact {
  // 注意 Number(null) === 0 且 Number.isFinite(0) 为 true，
  // 若不先排除 null/undefined，被污染成 null 的字段会被误当作合法的 0。
  const rawRef = fact.referenceCount
  const rawConf = fact.confidence
  const ref = rawRef === null || rawRef === undefined ? NaN : Number(rawRef)
  const conf = rawConf === null || rawConf === undefined ? NaN : Number(rawConf)
  fact.referenceCount = Number.isFinite(ref) ? Math.max(1, Math.min(ref, 9999)) : 1
  fact.confidence = Number.isFinite(conf) ? Math.max(0, Math.min(conf, 1)) : 0.8
  return fact
}

/** 超出上限时裁剪：保留价值更高的事实（分类权重 × 热度，其次看更新时间） */
function capFacts(facts: HermesFact[]): HermesFact[] {
  if (facts.length <= MAX_FACTS) return facts
  const scored = facts.map((f) => {
    const weight = FACT_CATEGORY_META[f.category]?.weight ?? 1
    const freshness = Date.parse(f.updatedAt || f.createdAt || '') || 0
    return { fact: f, score: weight * f.referenceCount * f.confidence, freshness }
  })
  scored.sort((a, b) => (b.score - a.score) || (b.freshness - a.freshness))
  return scored.slice(0, MAX_FACTS).map((item) => item.fact)
}

/**
 * 保存本地快照。
 *
 * localStorage 是同步阻塞 API，直接在对话收尾链路里全量 stringify + 写入，
 * 快照变大后会卡住渲染主线程（表现为窗口「未响应」）。
 * 这里改为：先净化并裁剪数据，再让写盘让出一帧，避免阻塞交互。
 */
async function saveLocal(snapshot: HermesSnapshot, uid: string): Promise<void> {
  snapshot.updatedAt = new Date().toISOString()
  snapshot.facts = capFacts(snapshot.facts.map(sanitizeFact))

  const payload = JSON.stringify(snapshot)
  const storageKey = storageKeyFor(uid)
  // 让出主线程：写盘发生在下一个宏任务，UI 先完成本轮渲染
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  try {
    localStorage.setItem(storageKey, payload)
  } catch (e) {
    console.warn('[Hermes] 保存记忆失败:', e)
  }
}

// ==================== 后端同步 ====================

/** 同步到后端（静默，失败不影响）；anon 桶不做同步 */
async function syncToBackend(snapshot: HermesSnapshot, uid: string): Promise<void> {
  // 没有 uid 时只写本机匿名桶，绝不上传（避免污染账号记忆）。
  if (!uid || uid === ANON_UID) return
  // 切账号竞态：快照属于旧 uid 时绝不用新账号 token 上传，避免串话。
  if (currentHermesUid() !== uid) return
  try {
    await clientFetch(`${API_BASE_URL}${API_BASE}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ facts: snapshot.facts }),
    })
  } catch { /* 静默失败 */ }
}

/** 从后端拉取合并；anon 桶不拉取 */
async function pullFromBackend(local: HermesSnapshot, uid: string): Promise<HermesSnapshot> {
  if (!uid || uid === ANON_UID) return local
  try {
    const res = await clientFetch(`${API_BASE_URL}${API_BASE}/pull`)
    if (!res.ok) return local
    // 后端统一响应是 {status, info, data:{facts}}，旧代码读 json.facts
    // 永远为空，换设备/重装后云端备份恢复不了。
    const json = (await res.json().catch(() => null)) as {
      facts?: HermesFact[]
      data?: { facts?: HermesFact[] }
    } | null
    const remoteFacts = json?.data?.facts ?? json?.facts
    if (!remoteFacts?.length) return local
    // 合并：后端事实优先（去重合并）
    for (const remoteFact of remoteFacts) {
      const exists = local.facts.find((f) => isSameFact(f.content, remoteFact.content))
      if (exists) {
        hermesEngine.mergeTwoFacts(exists, remoteFact)
      } else {
        local.facts.push(remoteFact)
      }
    }
    local.updatedAt = new Date().toISOString()
    return local
  } catch {
    return local
  }
}

// ==================== 公共 API ====================

export interface HermesStorageStats {
  totalFacts: number
  byCategory: Record<string, number>
  lastUpdated: string
}

/**
 * Hermes 记忆存储 API。
 */
export const hermesStorage = {
  /**
   * 加载所有记忆事实。
   */
  async load(): Promise<HermesFact[]> {
    const snapshot = await loadLocal(currentHermesUid())
    return snapshot.facts
  },

  /**
   * 从对话文本中提炼事实并保存。
   * 返回提取结果摘要。
   */
  async processAndSave(
    text: string,
    sourceUuid?: string,
  ): Promise<ExtractionResult> {
    const uid = currentHermesUid()
    const snapshot = await loadLocal(uid)
    const result = await hermesEngine.processConversation(text, snapshot.facts, sourceUuid)

    console.log(
      `[Hermes] 本轮提炼: +${result.added.length} 新增, ~${result.merged.length} 合并, -${result.discarded.length} 丢弃, =${result.skipped.length} 跳过`,
      result.added.length > 0 ? result.added.map((f) => f.content) : '',
    )

    // 仅在有新增或变更时保存
    if (result.added.length > 0 || result.merged.length > 0) {
      await saveLocal(snapshot, uid)
      // 后台异步同步（只上传本轮 uid 的快照）
      void syncToBackend(snapshot, uid)
    }

    return result
  },

  /**
   * 删除单条事实。
   */
  async remove(factId: string): Promise<void> {
    const uid = currentHermesUid()
    const snapshot = await loadLocal(uid)
    snapshot.facts = snapshot.facts.filter((f) => f.id !== factId)
    await saveLocal(snapshot, uid)
    void syncToBackend(snapshot, uid)
  },

  /**
   * 手动添加一条事实。
   */
  async add(content: string, category: string = 'knowledge'): Promise<HermesFact> {
    const uid = currentHermesUid()
    const snapshot = await loadLocal(uid)
    const now = new Date().toISOString()
    const fact: HermesFact = {
      id: (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).slice(0, 8),
      content,
      category: category as HermesFact['category'],
      confidence: 1.0,
      createdAt: now,
      updatedAt: now,
      referenceCount: 1,
    }
    snapshot.facts.push(fact)
    await saveLocal(snapshot, uid)
    void syncToBackend(snapshot, uid)
    return fact
  },

  /**
   * 清空当前用户的记忆。
   */
  async clearAll(): Promise<void> {
    const uid = currentHermesUid()
    const snapshot: HermesSnapshot = { version: 1, updatedAt: new Date().toISOString(), facts: [] }
    await saveLocal(snapshot, uid)
    void syncToBackend(snapshot, uid)
  },

  /**
   * 手动触发去重合并（扫描已有事实，合并相似条目）。
   */
  async deduplicate(): Promise<{ merged: number; removed: number }> {
    const uid = currentHermesUid()
    const snapshot = await loadLocal(uid)
    const { facts } = snapshot
    let merged = 0

    // 用下标集合标记已被合并掉的条目。
    // 早期实现用 facts[j] = facts[i] 占位，会让数组里出现同一对象的多个引用，
    // 后续 mergeTwoFacts 反复对同一对象自累加 referenceCount，
    // 几十条相似事实就能把该值放大到 Infinity（再序列化成 null），必须避免。
    const mergedIdx = new Set<number>()

    for (let i = 0; i < facts.length; i++) {
      if (mergedIdx.has(i)) continue
      for (let j = i + 1; j < facts.length; j++) {
        if (mergedIdx.has(j)) continue
        if (isSameFact(facts[i].content, facts[j].content)) {
          hermesEngine.mergeTwoFacts(facts[i], facts[j])
          mergedIdx.add(j)
          merged++
        }
      }
    }

    if (mergedIdx.size === 0) {
      return { merged: 0, removed: 0 }
    }

    snapshot.facts = facts.filter((_f, idx) => !mergedIdx.has(idx))
    const removed = mergedIdx.size

    await saveLocal(snapshot, uid)
    void syncToBackend(snapshot, uid)

    return { merged, removed }
  },

  /**
   * 获取存储统计。
   */
  async stats(): Promise<HermesStorageStats> {
    const facts = await this.load()
    const byCategory: Record<string, number> = {}
    for (const f of facts) {
      byCategory[f.category] = (byCategory[f.category] ?? 0) + 1
    }
    return {
      totalFacts: facts.length,
      byCategory,
      lastUpdated: new Date().toISOString(),
    }
  },

  /**
   * 从后端拉取并合并。
   */
  async pullFromServer(): Promise<void> {
    const uid = currentHermesUid()
    const snapshot = await loadLocal(uid)
    const merged = await pullFromBackend(snapshot, uid)
    await saveLocal(merged, uid)
  },
}
