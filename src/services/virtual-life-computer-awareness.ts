const STORAGE_PREFIX = '0i0.virtual-life-computer-awareness.v1:'

function storageKey(conversationId: string): string {
  return `${STORAGE_PREFIX}${conversationId}`
}

/**
 * 虚拟生命的「电脑感知」是会话级授权，和桌面控制分开保存。
 *
 * 这只表示用户可以让她主动看一眼屏幕；不包含鼠标、键盘或窗口控制权。
 * 默认关闭，只有当前会话明确开启后才会把只读工具交给模型。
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

