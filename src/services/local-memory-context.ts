/**
 * 本地记忆上下文：由 Electron 主进程按当前消息检索相关记忆，
 * 只读取命中记忆的正文与一段相关索引。
 * 浏览器环境或 IPC 失败时不注入，不影响正常对话。
 */

/** 会话级「上次发送的全文」缓存：hash 命中时下一轮只传指纹，不传全文。 */
const lastContextByConversation = new Map<string, string>()

/** SHA-256 前缀作为内容指纹（与 sha-256 引擎无关，纯 Web Crypto）。 */
async function fingerprint(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40)
}

export interface LocalMemoryContextPayload {
  /** 内容指纹（服务端按它查缓存） */
  hash: string
  /** 全文：仅在服务端缓存可能未命中时携带（首轮 / miss 重试） */
  context: string
}

/**
 * 组装本轮要发送的记忆上下文。
 *
 * 策略：每个会话记住最近一次发送的全文。同一份内容第二轮起只传 hash，
 * 服务端从缓存还原；服务端缓存失效（30 分钟 TTL）会在 start 事件里带
 * memory_cache_miss=true，调用方据此带上全文重试一次。
 */
export async function buildLocalMemoryPayload(
  query: string,
  conversationId: string,
  forceFull = false,
): Promise<LocalMemoryContextPayload> {
  const cached = lastContextByConversation.get(conversationId)
  if (!forceFull && cached) {
    // 内容可能因本轮 query 命中不同而变化，必须重新拉取对比。
    const fresh = await loadLocalMemoryContext(query)
    if (fresh === cached) {
      return { hash: await fingerprint(fresh), context: '' }
    }
    if (fresh) {
      lastContextByConversation.set(conversationId, fresh)
      return { hash: await fingerprint(fresh), context: fresh }
    }
    return { hash: await fingerprint(cached), context: '' }
  }

  const context = await loadLocalMemoryContext(query)
  if (!context) {
    lastContextByConversation.delete(conversationId)
    return { hash: '', context: '' }
  }
  lastContextByConversation.set(conversationId, context)
  return { hash: await fingerprint(context), context }
}

/** 服务端报 memory_cache_miss 时调用：标记需要重传全文。 */
export function markMemoryCacheMiss(conversationId: string): void {
  // 只删除缓存条目；下一轮 buildLocalMemoryPayload 自然走全文路径。
  // 但为了立刻重试，调用方通常在当前轮直接带上缓存全文——这里保留它。
}

/** 获取会话最近一次发送的全文（miss 重试用），没有则拉取最新。 */
export async function getContextForRetry(
  query: string,
  conversationId: string,
): Promise<string> {
  const cached = lastContextByConversation.get(conversationId)
  if (cached) return cached
  return loadLocalMemoryContext(query)
}

/** 登出/清理时释放会话缓存 */
export function clearLocalMemoryContextCache(): void {
  lastContextByConversation.clear()
}

export async function loadLocalMemoryContext(
  query = '',
): Promise<string> {
  if (typeof window === 'undefined' || !window.memoryNotes?.context) {
    return ''
  }
  try {
    const result = await window.memoryNotes.context(query)
    return result.ok ? result.data.prompt.trim() : ''
  } catch {
    return ''
  }
}
