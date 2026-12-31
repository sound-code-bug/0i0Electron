import { useSyncExternalStore } from 'react'

/**
 * 「最大权限」是**会话级**授权，不是设备级开关：
 * - 只对写入时的那一段对话放行全部能力（终端、文件、桌面点击/关闭/查看、
 *   浏览器、摄像头、脚本、自建工具……），也不再逐项弹审批；
 * - 换一段对话自动失效，不会把上一段对话的授权带过去；
 * - 用户可以随时在输入区点开胶囊查看授权内容并关闭。
 *
 * 与 `terminal-approval-mode` 的 `full` 区别：`full` 是设备级全局模式，
 * 会影响这台机器上所有会话与角色；这里的授权只落在当前会话 uuid 上。
 */
const STORAGE_KEY = '0i0.conversation-max-permission.v1'

const listeners = new Set<() => void>()
let storageBound = false

function readGranted(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(
      parsed.filter((item): item is string => typeof item === 'string' && item !== ''),
    )
  } catch {
    return new Set()
  }
}

let granted = readGranted()

function persist(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...granted]))
  } catch {
    // 本地存储不可用时，授权只在本次运行期间有效。
  }
}

function emit(): void {
  listeners.forEach((listener) => listener())
}

/** 跨窗口同步：设置独立窗口撤销最大权限后，主窗口靠 storage 事件刷新。 */
function bindStorageSync(): void {
  if (storageBound || typeof window === 'undefined') return
  storageBound = true
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return
    granted = readGranted()
    emit()
  })
}

export function subscribeConversationMaxPermission(
  listener: () => void,
): () => void {
  bindStorageSync()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function subscribe(listener: () => void): () => void {
  return subscribeConversationMaxPermission(listener)
}

/** 本机全部已开启「最大权限」的会话 uuid（设置页汇总用）。 */
export function listConversationMaxPermissionIds(): string[] {
  bindStorageSync()
  return [...granted]
}

export function isConversationMaxPermission(
  conversationId?: string | null,
): boolean {
  bindStorageSync()
  if (!conversationId) return false
  return granted.has(conversationId)
}

export function setConversationMaxPermission(
  conversationId: string | null | undefined,
  enabled: boolean,
): void {
  if (!conversationId) return
  const current = granted.has(conversationId)
  if (current === enabled) return
  if (enabled) granted.add(conversationId)
  else granted.delete(conversationId)
  persist()
  emit()
}

/** 退出登录 / 切换账号时清空，避免下个账号继承授权 */
export function clearConversationMaxPermissions(): void {
  const hadAny = granted.size > 0
  granted = new Set()
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // 内存态已清空，本次运行内授权已经失效。
    }
  }
  if (hadAny) emit()
}

export function useConversationMaxPermission(
  conversationId?: string | null,
): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isConversationMaxPermission(conversationId),
    () => false,
  )
}
