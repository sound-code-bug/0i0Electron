import { useSyncExternalStore } from 'react'

export type TerminalApprovalMode = 'manual' | 'auto' | 'full'

export const TERMINAL_APPROVAL_MODE_OPTIONS: Array<{
  value: TerminalApprovalMode
  label: string
  description: string
}> = [
  {
    value: 'manual',
    label: '手动审核',
    description: '每次终端执行前都由你确认',
  },
  {
    value: 'auto',
    label: '自动审核',
    description: '自动放行低风险命令，必要时再询问你',
  },
  {
    value: 'full',
    label: '最大权限',
    description: '所有终端命令、项目文件和本地工具直接执行，不再逐项询问',
  },
]

const STORAGE_KEY = 'terminal-approval-mode'
const listeners = new Set<() => void>()
let storageBound = false

/** 跨窗口同步：设置独立窗口改了模式，主窗口靠 storage 事件刷新。 */
function bindStorageSync(): void {
  if (storageBound || typeof window === 'undefined') return
  storageBound = true
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      listeners.forEach((listener) => listener())
    }
  })
}
// 对话模型默认拥有完整操作能力。用户仍可在输入区切回自动/手动审核。
// 旧用户已经保存的模式保持不变。
let fallbackMode: TerminalApprovalMode = 'full'

function normalizeMode(value: unknown): TerminalApprovalMode {
  return value === 'manual' || value === 'full' || value === 'auto'
    ? value
    : 'full'
}

export function getTerminalApprovalMode(): TerminalApprovalMode {
  if (typeof window === 'undefined') return fallbackMode
  try {
    return normalizeMode(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return fallbackMode
  }
}

export function setTerminalApprovalMode(mode: TerminalApprovalMode): void {
  const next = normalizeMode(mode)
  fallbackMode = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // 本地存储不可用时仍保留本次会话内设置。
    }
  }
  listeners.forEach((listener) => listener())
}

export function subscribeTerminalApprovalMode(
  listener: () => void,
): () => void {
  bindStorageSync()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function subscribe(listener: () => void): () => void {
  return subscribeTerminalApprovalMode(listener)
}

export function useTerminalApprovalMode(): TerminalApprovalMode {
  return useSyncExternalStore(
    subscribe,
    getTerminalApprovalMode,
    () => 'full',
  )
}
