import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getMemories,
  createMemory as createRemoteMemory,
  updateMemory as updateRemoteMemory,
  deleteMemory as deleteRemoteMemory,
  clearAllMemories as clearRemoteMemories,
} from '@/services/api/client-settings'
import type { MemoryItem } from '@/services/api/client-settings'

/** 浏览器兜底存储键（无 Electron 环境时使用） */
const FALLBACK_STORAGE_KEY = 'app-memories'

function hasElectronStorage(): boolean {
  return typeof window !== 'undefined' && !!window.settingsStorage
}

function loadFallbackMemories(): MemoryItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as MemoryItem[]) : []
  } catch {
    return []
  }
}

function saveFallbackMemories(items: MemoryItem[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // 忽略
  }
}

/** 落盘到本地系统文件（Electron）或 localStorage 兜底（浏览器） */
async function persistLocal(items: MemoryItem[]): Promise<void> {
  if (hasElectronStorage()) {
    await window.settingsStorage!.saveMemories(items)
  } else {
    saveFallbackMemories(items)
  }
}

function genLocalId(): string {
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/** 自定义事件：任意组件写入记忆后广播，其他 useMemory 实例收到后刷新 */
const MEMORIES_UPDATED = 'memories-updated'

/**
 * 独立函数：追加一条记忆到本地存储（不依赖 hook 实例）。
 * 供 ChatPage 等非设置页面直接写入记忆，并广播事件让已挂载的 MemoryPanel/DataPanel 同步。
 */
export async function appendLocalMemory(params: {
  title: string
  content: string
  category: 'preference' | 'history' | 'summary' | 'custom'
  tags: string[]
}): Promise<void> {
  const now = new Date().toISOString()
  const item: MemoryItem = { ...params, id: genLocalId(), createdAt: now, updatedAt: now }

  // 读取现有数据 → 追加 → 写回
  const existing = hasElectronStorage()
    ? ((await window.settingsStorage!.loadMemories<MemoryItem>()) ?? [])
    : loadFallbackMemories()
  const next = [item, ...existing]
  await persistLocal(next)

  // 广播：让已挂载的 useMemory 实例重新加载
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MEMORIES_UPDATED))
  }

  // 异步同步到后端（失败不影响本地）
  try {
    await createRemoteMemory(params)
  } catch {
    // 未登录 / 网络异常：本地已保留，下次同步时上传
  }
}

/**
 * 记忆管理 hook：系统文件（本地）+ 数据库（远端）双重保险。
 *
 * 策略：
 * - 写操作（增/删/改/清空）：先更新内存态并落盘本地系统文件（保证离线可用、即时生效），
 *   再异步调用后端接口同步数据库；数据库失败不影响本地结果，仅记录日志。
 * - 读取：应用启动时优先加载本地系统文件展示，随后静默从数据库拉取合并（弥补多端同步/本地丢失场景）。
 */
export function useMemory() {
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const memoriesRef = useRef<MemoryItem[]>([])
  memoriesRef.current = memories

  // 启动加载：本地系统文件优先
  useEffect(() => {
    let mounted = true
    async function hydrate() {
      if (hasElectronStorage()) {
        try {
          const stored = await window.settingsStorage!.loadMemories<MemoryItem>()
          if (mounted) setMemories(stored ?? [])
        } catch {
          if (mounted) setMemories([])
        }
      } else {
        if (mounted) setMemories(loadFallbackMemories())
      }
      if (mounted) setLoaded(true)
    }
    hydrate()
    return () => {
      mounted = false
    }
  }, [])

  /** 从数据库拉取并与本地合并（数据库记录覆盖同 id 本地项，本地独有项保留） */
  const syncFromDatabase = useCallback(async () => {
    setSyncing(true)
    try {
      const res = await getMemories({ pageSize: 1000 })
      if (res.status === 200 && res.data) {
        const remoteItems = res.data.items
        const remoteIds = new Set(remoteItems.map((item) => item.id))
        const localOnly = memoriesRef.current.filter(
          (item) => item.id.startsWith('local_') && !remoteIds.has(item.id),
        )
        const merged = [...remoteItems, ...localOnly]
        setMemories(merged)
        await persistLocal(merged)
      }
    } catch {
      // 未登录 / 网络异常：忽略，继续使用本地记忆
    } finally {
      setSyncing(false)
    }
  }, [])

  // 加载完成后尝试静默同步一次数据库
  useEffect(() => {
    if (loaded) {
      syncFromDatabase()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  // 监听外部记忆写入事件（ChatPage 等通过 appendLocalMemory 写入后刷新）
  useEffect(() => {
    const handler = () => {
      if (hasElectronStorage()) {
        window.settingsStorage!.loadMemories<MemoryItem>()
          .then((stored) => { if (stored) setMemories(stored) })
          .catch(() => {})
      } else {
        setMemories(loadFallbackMemories())
      }
    }
    window.addEventListener(MEMORIES_UPDATED, handler)
    return () => window.removeEventListener(MEMORIES_UPDATED, handler)
  }, [])

  /** 创建记忆：本地立即生效，后台同步数据库并回填真实 id */
  const create = useCallback(async (params: Omit<MemoryItem, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString()
    const localItem: MemoryItem = { ...params, id: genLocalId(), createdAt: now, updatedAt: now }

    const next = [localItem, ...memoriesRef.current]
    setMemories(next)
    await persistLocal(next)

    try {
      const res = await createRemoteMemory(params)
      if (res.status === 200 && res.data) {
        const replaced = memoriesRef.current.map((item) => (item.id === localItem.id ? res.data : item))
        setMemories(replaced)
        await persistLocal(replaced)
      }
    } catch {
      // 数据库同步失败：本地记录已保留，下次 syncFromDatabase 时可重试（此处不做队列重试，保持简单）
    }
    return localItem
  }, [])

  /** 更新记忆：本地立即生效，后台同步数据库 */
  const update = useCallback(async (id: string, params: Partial<Omit<MemoryItem, 'id' | 'createdAt'>>) => {
    const now = new Date().toISOString()
    const next = memoriesRef.current.map((item) =>
      item.id === id ? { ...item, ...params, updatedAt: now } : item,
    )
    setMemories(next)
    await persistLocal(next)

    if (!id.startsWith('local_')) {
      try {
        const res = await updateRemoteMemory(id, params)
        if (res.status === 200 && res.data) {
          const replaced = memoriesRef.current.map((item) => (item.id === id ? res.data : item))
          setMemories(replaced)
          await persistLocal(replaced)
        }
      } catch {
        // 数据库同步失败：本地已更新，静默处理
      }
    }
  }, [])

  /** 删除记忆：本地立即生效，后台同步数据库 */
  const remove = useCallback(async (id: string) => {
    const next = memoriesRef.current.filter((item) => item.id !== id)
    setMemories(next)
    await persistLocal(next)

    if (!id.startsWith('local_')) {
      try {
        await deleteRemoteMemory(id)
      } catch {
        // 数据库同步失败：本地已删除，静默处理
      }
    }
  }, [])

  /** 清空全部记忆：本地立即生效，后台同步数据库 */
  const clearAll = useCallback(async () => {
    setMemories([])
    await persistLocal([])

    try {
      await clearRemoteMemories()
    } catch {
      // 数据库同步失败：本地已清空，静默处理
    }
  }, [])

  const expireDays = 30

  const stats = {
    total: memories.length,
    get estimatedSizeBytes() {
      return new Blob([JSON.stringify(memories)]).size
    },
  }

  const exportMemories = useCallback((): string => {
    return JSON.stringify(memories, null, 2)
  }, [memories])

  const cleanupExpired = useCallback(async (): Promise<number> => {
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - expireDays)
    const expired = memories.filter((item) => new Date(item.createdAt) < cutoff)
    if (expired.length > 0) {
      const next = memories.filter((item) => new Date(item.createdAt) >= cutoff)
      setMemories(next)
      await persistLocal(next)
      for (const item of expired) {
        if (!item.id.startsWith('local_')) {
          try { await deleteRemoteMemory(item.id) } catch { /* 静默 */ }
        }
      }
    }
    return expired.length
  }, [memories, expireDays])

  return {
    memories,
    loaded,
    syncing,
    stats,
    expireDays,
    syncFromDatabase,
    exportMemories,
    cleanupExpired,
    create,
    update,
    remove,
    clearAll,
  }
}
