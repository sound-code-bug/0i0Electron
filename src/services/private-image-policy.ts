import { useSyncExternalStore } from 'react'

/**
 * 私有画面策略。
 *
 * 桌面截图、摄像头画面、浏览器可见区域都属于用户隐私，默认**不出本机**：
 * 请求里不带像素，模型只能依靠 desktop_observe 返回的 UI 元素树操作。
 * 用户显式切到 model-ephemeral 时，画面只为当前这一轮推理发送，
 * 服务端必须保证不落盘、不入库。
 *
 * 旧版本把这些图当成普通聊天图片上传，服务端会写进
 * public/attach/chat-input 与 agent_messages.tools，属于本模块要消除的行为。
 */
export type PrivateImagePolicy = 'local-only' | 'model-ephemeral'

const STORAGE_KEY = '0i0.private-image-policy.v1'
const listeners = new Set<() => void>()
let storageBound = false

/** 跨窗口同步：设置独立窗口改了策略，主窗口靠 storage 事件刷新内存态。 */
function bindStorageSync(): void {
  if (storageBound || typeof window === 'undefined') return
  storageBound = true
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return
    const next = normalize(
      event.key === null ? null : event.newValue,
    )
    if (next === current) return
    current = next
    emit()
  })
}

function normalize(value: unknown): PrivateImagePolicy {
  return value === 'model-ephemeral' ? 'model-ephemeral' : 'local-only'
}

let current: PrivateImagePolicy = (() => {
  if (typeof window === 'undefined') return 'local-only'
  try {
    return normalize(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return 'local-only'
  }
})()

function emit(): void {
  listeners.forEach((listener) => listener())
}

export function getPrivateImagePolicy(): PrivateImagePolicy {
  bindStorageSync()
  return current
}

/** 只有用户显式允许时，私有画面才会进入模型请求。 */
export function canSendPrivateImages(): boolean {
  return getPrivateImagePolicy() === 'model-ephemeral'
}

export function setPrivateImagePolicy(next: PrivateImagePolicy): void {
  const value = normalize(next)
  if (value === current) return
  current = value
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // 存不下就只在本次运行生效，默认仍是 local-only。
    }
  }
  emit()
}

export function subscribePrivateImagePolicy(listener: () => void): () => void {
  bindStorageSync()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 退出登录 / 切换账号时恢复默认：本机画面不出本机。 */
export function clearPrivateImagePolicy(): void {
  const changed = current !== 'local-only'
  current = 'local-only'
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // 内存态已恢复默认，本次运行内仍然生效。
    }
  }
  if (changed) emit()
}

export function usePrivateImagePolicy(): PrivateImagePolicy {
  return useSyncExternalStore(
    subscribePrivateImagePolicy,
    getPrivateImagePolicy,
    () => 'local-only',
  )
}

export function useCanSendPrivateImages(): boolean {
  return useSyncExternalStore(
    subscribePrivateImagePolicy,
    canSendPrivateImages,
    () => false,
  )
}

const INLINE_IMAGE = new RegExp(
  ['da', 'ta', ':', 'image/[a-z0-9.+-]+;base64,'].join(''),
  'gi',
)

/**
 * 把正文里的内联图片数据换成占位符。
 *
 * 桌面观察的返回体里同时带 screenshot 和 elements，后者是模型真正用来
 * 定位控件的文本。内联 base64 只是冗余，留在工具结果里会：
 * 1. 被服务端写进 agent_messages.tools（历史消息里永久留存）；
 * 2. 每轮续跑都把整段 base64 重新塞回上下文，白白烧 token。
 */
export function redactInlineImageData(value: string): string {
  if (!value || !value.includes('base64,')) return value
  return value.replace(INLINE_IMAGE, '[本地画面已省略]')
}

/** 从任意返回体里剔除内联图片，返回可直接入库/回传的 JSON 文本。 */
export function redactInlineImagesInPayload(payload: unknown): unknown {
  if (typeof payload === 'string') return redactInlineImageData(payload)
  if (!payload || typeof payload !== 'object') return payload
  if (Array.isArray(payload)) {
    return payload.map((item) => redactInlineImagesInPayload(item))
  }
  const next: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (
      typeof value === 'string' &&
      (key === 'screenshot' || key === 'image' || value.includes('base64,'))
    ) {
      next[key] = redactInlineImageData(value)
      continue
    }
    next[key] = redactInlineImagesInPayload(value)
  }
  return next
}
