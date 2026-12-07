const STORAGE_PREFIX = '0i0.virtual-life-computer-awareness.v1:'

function storageKey(conversationId: string): string {
  return `${STORAGE_PREFIX}${conversationId}`
}

/**
 * 虚拟生命的「电脑访问」是会话级总授权，和应用系统权限分开保存。
 *
 * 开启后，文件、终端、浏览器、系统信息和桌面能力在当前会话内全部可用；
 * 写入、删除、脚本等敏感动作仍必须经过审批。
 * 默认关闭，关闭虚拟生命时同时撤销。
 */
export function isVirtualLifeComputerAwarenessEnabled(
  conversationId?: string | null,
): boolean {
  const id = String(conversationId ?? '').trim()
  if (!id || typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(storageKey(id)) === '1'
  } catch {
    return false
  }
}

export function setVirtualLifeComputerAwareness(
  conversationId: string,
  enabled: boolean,
): void {
  const id = String(conversationId ?? '').trim()
  if (!id || typeof window === 'undefined') return
  try {
    if (enabled) {
      window.localStorage.setItem(storageKey(id), '1')
    } else {
      window.localStorage.removeItem(storageKey(id))
    }
  } catch {
    // 本地存储不可用时保持关闭，避免产生无法撤销的隐式授权。
  }
}

