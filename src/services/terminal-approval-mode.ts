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
    label: '完全访问',
    description: '所有终端命令直接执行，不再询问',
  },
]

const STORAGE_KEY = 'terminal-approval-mode'
const listeners = new Set<() => void>()
let fallbackMode: TerminalApprovalMode = 'auto'

function normalizeMode(value: unknown): TerminalApprovalMode {
  return value === 'manual' || value === 'full' || value === 'auto'
    ? value
    : 'auto'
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

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTerminalApprovalMode(): TerminalApprovalMode {
  return useSyncExternalStore(
    subscribe,
    getTerminalApprovalMode,
    () => 'auto',
  )
}
