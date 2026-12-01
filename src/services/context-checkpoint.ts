/**
 * 预压缩 checkpoint（借鉴 Hermes Agent 的 pre-compress checkpoint）。
 *
 * 背景：SOUL.md 覆写（soul-distill）和 Hermes 记忆合并都会丢弃"原始对话
 * 中的细节"。如果 LLM 提炼失败或提炼质量差，原文里的信息就永远丢了。
 *
 * 参考 Hermes 的做法：在压缩/覆写发生之前，先把即将被提炼的原始素材
 * 完整落盘（checkpoint），提炼成功且质量可用时再删除；提炼失败时保留，
 * 下一次提炼可以带上这些素材重试。
 *
 * 存储：主进程 IPC → userData/checkpoints/<agentKey>.json。
 * 没有 IPC（浏览器环境）时退化为 localStorage，前缀 ctx-checkpoint:。
 */

const CHECKPOINT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 // 7 天

export interface ContextCheckpoint {
  agentKey: string
  /** 触发 checkpoint 时的对话轮次（约等于 soul-distill 的 turnCount） */
  turn: number
  createdAt: string
  /** 原始素材：上一轮完整对话（未截断） */
  rawTurn: string
  /** 提炼时用的 Hermes 事实快照（便于后续重试对齐） */
  factsSnapshot?: string[]
}

function checkpointStorageKey(agentKey: string): string {
  return `ctx-checkpoint:${agentKey}`
}

/** 写 checkpoint；失败静默（checkpoint 是兜底，不能阻塞提炼主链路） */
export async function saveContextCheckpoint(
  checkpoint: ContextCheckpoint,
): Promise<void> {
  const key = checkpointStorageKey(checkpoint.agentKey)
  try {
    if (typeof window !== 'undefined' && window.ipcRenderer) {
      await window.ipcRenderer.invoke('checkpoint:save', key, checkpoint)
      return
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(checkpoint))
    }
  } catch (error) {
    console.warn('[ContextCheckpoint] 保存失败:', error)
  }
}

/** 读 checkpoint；超过 7 天自动清掉（原始对话的时效性过了就没意义） */
export async function loadContextCheckpoint(
  agentKey: string,
): Promise<ContextCheckpoint | null> {
  const key = checkpointStorageKey(agentKey)
  try {
    let raw: string | null = null
    if (typeof window !== 'undefined' && window.ipcRenderer) {
      const result = await window.ipcRenderer.invoke('checkpoint:load', key)
      raw = result?.ok ? String(result.content ?? '') : null
    } else if (typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(key)
    }
    if (!raw) return null
    const parsed = JSON.parse(raw) as ContextCheckpoint
    const age = Date.now() - Date.parse(parsed.createdAt || '')
    if (!Number.isFinite(age) || age > CHECKPOINT_MAX_AGE_MS) {
      await clearContextCheckpoint(agentKey)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** 删 checkpoint（提炼成功后调用） */
export async function clearContextCheckpoint(agentKey: string): Promise<void> {
  const key = checkpointStorageKey(agentKey)
  try {
    if (typeof window !== 'undefined' && window.ipcRenderer) {
      await window.ipcRenderer.invoke('checkpoint:clear', key)
      return
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key)
    }
  } catch { /* 静默 */ }
}
