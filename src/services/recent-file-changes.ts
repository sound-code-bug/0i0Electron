import { useSyncExternalStore } from 'react'

/**
 * 每一轮对话结束后，主进程回扫出来的「这一轮改过的文件」。
 *
 * 脚本类工具（node / python / 终端）不会回报写了什么，所以由主进程按
 * 修改时间窗扫一遍常见目录。这里只负责按会话存住结果给界面用。
 */

export interface TurnFileChange {
  path: string
}

const EMPTY: TurnFileChange[] = []
const byConversation = new Map<string, TurnFileChange[]>()
const listeners = new Set<() => void>()

export async function recordTurnFileChanges(
  conversationId: string | null | undefined,
  since: number,
): Promise<void> {
  if (!conversationId || !since) return
  const api = window.desktopTools
  if (!api) return
  try {
    const result = (await api.tool('desktop_recent_changes', { since })) as {
      ok?: boolean
      files?: Array<{ path?: unknown }>
    } | null
    const files: TurnFileChange[] = Array.isArray(result?.files)
      ? result.files
        .map((item) => (typeof item?.path === 'string' ? { path: item.path } : null))
        .filter((item): item is TurnFileChange => item !== null)
      : []
    byConversation.set(conversationId, files)
    listeners.forEach((listener) => listener())
  } catch {
    // 只是展示信息，失败就不显示，不打扰对话
  }
}

export function useTurnFileChanges(
  conversationId?: string | null,
): TurnFileChange[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (conversationId ? byConversation.get(conversationId) ?? EMPTY : EMPTY),
    () => EMPTY,
  )
}
