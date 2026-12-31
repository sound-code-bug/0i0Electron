import { useSyncExternalStore } from 'react'

const STORAGE_PREFIX = '0i0.virtual-life-computer-awareness.v1:'
/** 全局电脑访问开关（2026-12-31 起不再按会话）：设置后对所有会话生效。 */
const GLOBAL_STORAGE_KEY = '0i0.virtual-life-computer-awareness.global.v1'
const listeners = new Set<() => void>()
let revision = 0
let storageBound = false

function storageKey(conversationId: string): string {
  return `${STORAGE_PREFIX}${conversationId}`
}

function emit(): void {
  revision += 1
  listeners.forEach((listener) => listener())
}

/**
 * 跨窗口同步：设置独立窗口与主窗口各有一份 JS 运行时，
 * localStorage 的 storage 事件只在「其它窗口」触发，正好用来刷新本窗口。
 * 本窗口内的修改由 setVirtualLifeComputerAwareness 主动 emit。
 */
function bindStorageSync(): void {
  if (storageBound || typeof window === 'undefined') return
  storageBound = true
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === GLOBAL_STORAGE_KEY || event.key.startsWith(STORAGE_PREFIX)) emit()
  })
}

export function subscribeVirtualLifeComputerAwareness(
  listener: () => void,
): () => void {
  bindStorageSync()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 全局开关值；null 表示还没设置过全局（沿用存量按会话记录）。 */
export function getGlobalComputerAwareness(): boolean | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(GLOBAL_STORAGE_KEY)
    if (raw === '1') return true
    if (raw === '0') return false
    return null
  } catch {
    return null
  }
}

export function setGlobalComputerAwareness(enabled: boolean): void {
  if (typeof window === 'undefined') return
  const before = getGlobalComputerAwareness()
  try {
    window.localStorage.setItem(GLOBAL_STORAGE_KEY, enabled ? '1' : '0')
    if (!enabled) {
      // 关全局时一并清掉存量按会话记录，避免以后切回旧逻辑时残留授权。
      for (const id of listVirtualLifeComputerAwarenessConversationIds()) {
        window.localStorage.removeItem(storageKey(id))
      }
    }
  } catch {
    return
  }
  if (before !== enabled) emit()
}

/**
 * 虚拟生命的「电脑访问」是全局总授权，和应用系统权限分开保存。
 *
 * 开启后，文件、终端、浏览器、系统信息和桌面能力在当前会话内全部可用；
 * 写入、删除、脚本等敏感动作仍必须经过审批。
 * 默认关闭，关闭虚拟生命时同时撤销。
 */
export function isVirtualLifeComputerAwarenessEnabled(
  conversationId?: string | null,
): boolean {
  const id = String(conversationId ?? '').trim()
  if (!id || typeof window === 'undefined') return false
  const global = getGlobalComputerAwareness()
  if (global !== null) return global
  try {
    return window.localStorage.getItem(storageKey(id)) === '1'
  } catch {
    return false
  }
}

export function setVirtualLifeComputerAwareness(
  conversationId: string,
  enabled: boolean,
): void {
  // 不再按会话：任一入口切换都写全局，对所有会话生效。
  void conversationId
  setGlobalComputerAwareness(enabled)
}

/** 本机全部已开启「允许访问电脑」的会话 uuid（设置页汇总用）。 */
export function listVirtualLifeComputerAwarenessConversationIds(): string[] {
  if (typeof window === 'undefined') return []
  const ids: string[] = []
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      if (window.localStorage.getItem(key) !== '1') continue
      const id = key.slice(STORAGE_PREFIX.length).trim()
      if (id) ids.push(id)
    }
  } catch {
    return []
  }
  return ids
}

/** 关闭虚拟生命时，撤销电脑访问（全局开关 + 存量按会话记录）。 */
export function clearVirtualLifeComputerAwarenessForConversations(
  conversationIds: Iterable<string>,
): void {
  // 全局口径：关闭虚拟生命收回电脑访问时，全局开关一并关闭。
  if (getGlobalComputerAwareness()) setGlobalComputerAwareness(false)
  let changed = false
  for (const conversationId of conversationIds) {
    const id = String(conversationId ?? '').trim()
    if (!id) continue
    if (isVirtualLifeComputerAwarenessEnabled(id)) changed = true
    try {
      window.localStorage.removeItem(storageKey(id))
    } catch {
      // 单个键清理失败不阻断其余会话。
    }
  }
  if (changed) emit()
}

/** 退出登录 / 切换账号时清空全部电脑访问授权。 */
export function clearAllVirtualLifeComputerAwareness(): void {
  try {
    window.localStorage.removeItem(GLOBAL_STORAGE_KEY)
  } catch {
    // 继续清按会话记录。
  }
  clearVirtualLifeComputerAwarenessForConversations(
    listVirtualLifeComputerAwarenessConversationIds(),
  )
  emit()
}

export function useVirtualLifeComputerAwareness(
  conversationId?: string | null,
): boolean {
  return useSyncExternalStore(
    subscribeVirtualLifeComputerAwareness,
    () => isVirtualLifeComputerAwarenessEnabled(conversationId),
    () => false,
  )
}

/** 电脑访问授权集合的版本号：列表型展示订阅它再重读 localStorage。 */
export function useVirtualLifeComputerAwarenessRevision(): number {
  return useSyncExternalStore(
    subscribeVirtualLifeComputerAwareness,
    () => revision,
    () => 0,
  )
}
