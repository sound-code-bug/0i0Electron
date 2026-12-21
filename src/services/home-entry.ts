import type { HomeContextBinding } from '@/services/api/client-chat'

export interface HomeEntryAttachment {
  name: string
  isImage: boolean
  /** 图片附件的 data URL（sessionStorage 只能存字符串） */
  dataUrl?: string
  /** 非图片附件上传后的服务端文件 ID */
  serverId?: number
}

export interface HomeEntryPayload {
  message: string
  bindings: HomeContextBinding[]
  attachments?: HomeEntryAttachment[]
}

const STORAGE_PREFIX = '0i0-home-entry:'
/**
 * 首页在尚未拿到会话 uuid 时先跳转，把待发送内容按助手 id 暂存。
 * 对话页创建会话后再按同一个助手 id 取走发送，避免失败残留的内容被误发到别的会话。
 */
function pendingStorageKey(agentId: string | number): string {
  return `${STORAGE_PREFIX}pending:${String(agentId)}`
}

function storageKey(conversationUuid: string): string {
  return `${STORAGE_PREFIX}${conversationUuid}`
}

function parseHomeEntry(raw: string | null): HomeEntryPayload | null {
  if (!raw) return null

  const parsed = JSON.parse(raw) as Partial<HomeEntryPayload>
  const attachments = Array.isArray(parsed.attachments)
    ? parsed.attachments.filter(
        (item): item is HomeEntryAttachment =>
          Boolean(
            item &&
              typeof item.name === 'string' &&
              item.name.trim() &&
              typeof item.isImage === 'boolean',
          ),
      )
    : []

  // 只有附件、没有文字时也允许继续发送。
  if (
    (typeof parsed.message !== 'string' || !parsed.message.trim()) &&
    attachments.length === 0
  ) {
    return null
  }

  return {
    message: typeof parsed.message === 'string' ? parsed.message : '',
    bindings: Array.isArray(parsed.bindings)
      ? parsed.bindings.filter(
          (item): item is HomeContextBinding =>
            Boolean(
              item &&
                (item.type === 'agent' ||
                  item.type === 'story' ||
                  item.type === 'skill') &&
                Number.isFinite(Number(item.id)) &&
                typeof item.name === 'string' &&
                item.name.trim(),
            ),
        )
      : [],
    attachments,
  }
}

export function stashHomeEntry(
  conversationUuid: string,
  payload: HomeEntryPayload,
): void {
  try {
    sessionStorage.setItem(storageKey(conversationUuid), JSON.stringify(payload))
  } catch {
    // 存储不可用时仍允许进入会话，只是不带首页附加资源。
  }
}

export function takeHomeEntry(
  conversationUuid: string,
): HomeEntryPayload | null {
  const key = storageKey(conversationUuid)
  try {
    const raw = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    return parseHomeEntry(raw)
  } catch {
    sessionStorage.removeItem(key)
    return null
  }
}

/** 首页点击发送时调用：此时还没有会话 uuid，先按待创建槽位保存。 */
export function stashPendingHomeEntry(
  agentId: string | number,
  payload: HomeEntryPayload,
): void {
  try {
    sessionStorage.setItem(pendingStorageKey(agentId), JSON.stringify(payload))
  } catch {
    // 存储不可用时仍允许进入会话，只是不带首页附加资源。
  }
}

export function takePendingHomeEntry(
  agentId: string | number,
): HomeEntryPayload | null {
  const key = pendingStorageKey(agentId)
  try {
    const raw = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    return parseHomeEntry(raw)
  } catch {
    sessionStorage.removeItem(key)
    return null
  }
}

/** 创建会话失败时清掉待发送内容，防止之后被误发给其他会话。 */
export function clearPendingHomeEntry(agentId: string | number): void {
  try {
    sessionStorage.removeItem(pendingStorageKey(agentId))
  } catch {
    // 忽略存储不可用
  }
}
