import type { HomeContextBinding } from '@/services/api/client-chat'

export interface HomeEntryAttachment {
  name: string
  isImage: boolean
  /** 图片附件的 data URL（sessionStorage 只能存字符串） */
  dataUrl?: string
  /** 非图片附件上传成功后由后端返回的文件 ID */
  serverId?: number
}

export interface HomeEntryPayload {
  message: string
  bindings: HomeContextBinding[]
  attachments?: HomeEntryAttachment[]
}

const STORAGE_PREFIX = '0i0-home-entry:'

function storageKey(conversationUuid: string): string {
  return `${STORAGE_PREFIX}${conversationUuid}`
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
  } catch {
    sessionStorage.removeItem(key)
    return null
  }
}
