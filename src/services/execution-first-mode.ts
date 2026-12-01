import { useSyncExternalStore } from 'react'

/**
 * 「执行优先」模式：让对话行为尽量贴近 Hermes 这类执行型 agent。
 *
 * 开启后的差异（全部在客户端完成，不依赖后端改协议）：
 * - 跳过能力预路由裁剪：每轮都把完整的本地工具集交给模型，不再只给
 *   “决策模型觉得这轮用得上”的那一小撮工具。对话优先的预路由会在模型
 *   说“我要读桌面文件”时只给 desktop 组、不给 files 组，于是模型手里
 *   根本没有 desktop_read_file，只能嘴上说“文件是空的”。
 * - 上报 prefetched_capability_keys 时直接声明全部本地能力组，避免服务端
 *   再从 tools 反推一次、二次裁剪。
 * - clientContext 里带 execution_first 标记，后端可据此把系统提示切成
 *   “先动手、后说话”的执行口吻；老后端不认识这个字段也不影响请求。
 * - 与会话级“最大权限”配合：执行优先只负责“给工具 + 给指令”，真正的
 *   静默放行沿用现有的最大权限 / 完全访问，不在此重复造授权体系。
 *
 * 这是会话级开关：换一段对话自动失效，和最大权限的边界保持一致。
 */
const STORAGE_KEY = '0i0.execution-first-mode.v1'

const listeners = new Set<() => void>()

function readEnabled(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(
      parsed.filter(
        (item): item is string => typeof item === 'string' && item !== '',
      ),
    )
  } catch {
    return new Set()
  }
}

let enabled = readEnabled()

function persist(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...enabled]))
  } catch {
    // 本地存储不可用时，开关只在本次运行期间有效。
  }
}

function emit(): void {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isExecutionFirstMode(
  conversationId?: string | null,
): boolean {
  if (!conversationId) return false
  return enabled.has(conversationId)
}

export function setExecutionFirstMode(
  conversationId: string | null | undefined,
  active: boolean,
): void {
  if (!conversationId) return
  const current = enabled.has(conversationId)
  if (current === active) return
  if (active) enabled.add(conversationId)
  else enabled.delete(conversationId)
  persist()
  emit()
}

/** 退出登录 / 切换账号时清空，避免下个账号继承执行模式。 */
export function clearExecutionFirstModes(): void {
  if (enabled.size === 0) return
  enabled = new Set()
  persist()
  emit()
}

export function useExecutionFirstMode(
  conversationId?: string | null,
): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isExecutionFirstMode(conversationId),
    () => false,
  )
}

/**
 * 执行优先模式下声明给服务端的全部本地能力组。
 *
 * 与 capability-groups.ts 的 key 保持一致。这里刻意宁多勿少：服务端最多
 * 忽略用不上的组，缺一个组却会让模型“手上没工具”。
 */
export const EXECUTION_FIRST_CAPABILITY_KEYS = [
  'desktop',
  'files',
  'system',
  'terminal',
  'browser',
  'web',
  'memory',
  'tasks',
  'skills',
  'api',
  'personal',
  'media',
  'wechat_gateway',
] as const
