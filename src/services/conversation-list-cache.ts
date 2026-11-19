import type { Conversation } from '@/services/api/client-chat'

/**
 * 最近会话列表本地缓存（加密）。
 *
 * 复用消息缓存那套 Electron safeStorage 加密（Windows 走 DPAPI，绑定当前
 * 系统用户），渲染层只读写结构化内容。列表是「整个用户一份」，缓存里带
 * userId 与 fetchedAt：换账号时会校验 userId，不一致直接丢弃，避免串数据。
 * 没有 ipcRenderer（浏览器预览）时直接跳过，不影响正常接口加载。
 */

export interface CachedConversationList {
  items: Conversation[]
  fetchedAt: number
  userId: string | number
}

interface RawCachedList {
  items?: unknown
  fetchedAt?: number
  userId?: string | number
}

function bridge() {
  return typeof window !== 'undefined' ? window.ipcRenderer : undefined
}

export async function loadCachedConversationList(
  userId: string | number | null | undefined,
): Promise<CachedConversationList | null> {
  const ipc = bridge()
  if (!ipc || userId === null || userId === undefined || userId === '') {
    return null
  }
  try {
    const result = (await ipc.invoke('conversation-list:load')) as {
      ok?: boolean
      data?: RawCachedList | null
    } | null
    if (!result?.ok || !result.data) return null
    const data = result.data
    if (!Array.isArray(data.items)) return null
    // 换账号后旧缓存必须失效；老版本缓存没有 userId，按「不一致」丢弃重建。
    if (String(data.userId ?? '') !== String(userId)) return null
    return {
      items: data.items as Conversation[],
      fetchedAt: Number(data.fetchedAt) || 0,
      userId: data.userId as string | number,
    }
  } catch {
    return null
  }
}

export async function saveCachedConversationList(
  items: Conversation[],
  userId: string | number | null | undefined,
): Promise<void> {
  const ipc = bridge()
  if (!ipc || userId === null || userId === undefined || userId === '') return
  try {
    await ipc.invoke('conversation-list:save', {
      items,
      fetchedAt: Date.now(),
      userId,
    })
  } catch {
    // 缓存失败不影响列表展示
  }
}

/** 删除单个会话后，把该项从缓存里去掉，避免首屏又渲染出已删会话。 */
export async function removeCachedConversation(
  uuid: string,
  userId: string | number | null | undefined,
): Promise<void> {
  if (!uuid) return
  const cached = await loadCachedConversationList(userId)
  if (!cached) return
  await saveCachedConversationList(
    cached.items.filter((item) => item.uuid !== uuid),
    userId,
  )
}
