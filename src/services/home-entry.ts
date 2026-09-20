import type { HomeContextBinding } from '@/services/api/client-chat'

export interface HomeEntryPayload {
  message: string
  bindings: HomeContextBinding[]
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
    if (typeof parsed.message !== 'string' || !parsed.message.trim()) {
      return null
    }

    return {
      message: parsed.message,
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
    }
  } catch {
    sessionStorage.removeItem(key)
    return null
  }
}
