import type { DialogueMessage } from '@/pages/dialogue/data'
import type { ChatMessage } from '@/services/api/client-chat'

/**
 * 对话消息本地缓存（加密）。
 *
 * 主进程用 Electron safeStorage 加密后写到 userData/message-cache；
 * 渲染层只负责读写结构化内容，不接触密钥。没有 ipcRenderer（浏览器预览）
 * 时直接跳过，不影响正常接口加载。
 */

export const MESSAGE_CACHE_TTL_MS = 5 * 60 * 1000

export interface CachedMessages {
  messages: DialogueMessage[]
  /** 原始接口消息，作为向上滚动和增量同步的主数据。 */
  rawMessages?: ChatMessage[]
  /** 最后一次从接口拉取的时间；本机新增消息不会推进它 */
  fetchedAt: number
  hasMore: boolean
  nextBeforeId: number | null
}

function bridge() {
  return typeof window !== 'undefined' ? window.ipcRenderer : undefined
}

export async function loadCachedMessages(
  uuid: string,
): Promise<CachedMessages | null> {
  const ipc = bridge()
  if (!ipc || !uuid) return null
  try {
    const result = (await ipc.invoke('message-cache:load', uuid)) as {
      ok?: boolean
      data?: {
        messages?: unknown
        rawMessages?: unknown
        fetchedAt?: number
        hasMore?: boolean
        nextBeforeId?: number | null
      } | null
    } | null
    if (!result?.ok || !result.data) return null
    const messages = result.data.messages
    if (!Array.isArray(messages)) return null
    return {
      messages: messages as DialogueMessage[],
      rawMessages: Array.isArray(result.data.rawMessages)
        ? (result.data.rawMessages as ChatMessage[])
        : undefined,
      fetchedAt: Number(result.data.fetchedAt) || 0,
      hasMore: Boolean(result.data.hasMore),
      nextBeforeId:
        typeof result.data.nextBeforeId === 'number'
          ? result.data.nextBeforeId
          : null,
    }
  } catch {
    return null
  }
}

export async function saveCachedMessages(
  uuid: string,
  data: Omit<CachedMessages, 'messages'> & { messages?: DialogueMessage[] },
): Promise<void> {
  const ipc = bridge()
  if (
    !ipc ||
    !uuid ||
    ((data.messages?.length ?? 0) === 0 && !data.rawMessages?.length)
  ) {
    return
  }
  try {
    await ipc.invoke('message-cache:save', {
      uuid,
      // 不传 messages 时主进程会保留上一版首屏视图，只更新原始消息与分页游标
      ...(data.messages ? { messages: data.messages } : {}),
      rawMessages: data.rawMessages,
      fetchedAt: data.fetchedAt,
      hasMore: data.hasMore,
      nextBeforeId: data.nextBeforeId,
    })
  } catch {
    // 缓存失败不影响对话
  }
}

/** 删除单个会话缓存；不传 uuid 清空全部 */
export async function clearCachedMessages(uuid?: string): Promise<void> {
  const ipc = bridge()
  if (!ipc) return
  try {
    await ipc.invoke('message-cache:clear', uuid)
  } catch {
    // 忽略
  }
}

/**
 * 群聊消息缓存。
 *
 * 复用同一套加密文件格式（主进程只负责加密任意 JSON），但 key 加前缀隔离：
 * 群聊消息是 GroupMessage（带 speaker_name / invite / narrator），
 * 与单聊的 DialogueMessage 结构不同，共用 key 会互相覆盖成错的结构。
 */
const GROUP_CACHE_PREFIX = 'group:'

export interface CachedGroupMessages<T> {
  messages: T[]
  fetchedAt: number
  hasMore: boolean
  nextBeforeId: number | null
}

export async function loadCachedGroupMessages<T>(
  uuid: string,
): Promise<CachedGroupMessages<T> | null> {
  const ipc = bridge()
  if (!ipc || !uuid) return null
  try {
    const result = (await ipc.invoke(
      'message-cache:load',
      `${GROUP_CACHE_PREFIX}${uuid}`,
    )) as {
      ok?: boolean
      data?: {
        messages?: unknown
        fetchedAt?: number
        hasMore?: boolean
        nextBeforeId?: number | null
      } | null
    } | null
    if (!result?.ok || !result.data) return null
    const messages = result.data.messages
    if (!Array.isArray(messages)) return null
    return {
      messages: messages as T[],
      fetchedAt: Number(result.data.fetchedAt) || 0,
      hasMore: Boolean(result.data.hasMore),
      nextBeforeId:
        typeof result.data.nextBeforeId === 'number'
          ? result.data.nextBeforeId
          : null,
    }
  } catch {
    return null
  }
}

export async function saveCachedGroupMessages<T>(
  uuid: string,
  data: Omit<CachedGroupMessages<T>, 'messages'> & { messages: T[] },
): Promise<void> {
  const ipc = bridge()
  if (!ipc || !uuid || data.messages.length === 0) return
  try {
    await ipc.invoke('message-cache:save', {
      uuid: `${GROUP_CACHE_PREFIX}${uuid}`,
      messages: data.messages,
      fetchedAt: data.fetchedAt,
      hasMore: data.hasMore,
      nextBeforeId: data.nextBeforeId,
    })
  } catch {
    // 缓存失败不影响对话
  }
}

export async function clearCachedGroupMessages(uuid: string): Promise<void> {
  const ipc = bridge()
  if (!ipc || !uuid) return
  try {
    await ipc.invoke('message-cache:clear', `${GROUP_CACHE_PREFIX}${uuid}`)
  } catch {
    // 忽略
  }
}
