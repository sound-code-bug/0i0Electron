/**
 * 侧边栏浏览器的控制权状态。
 *
 * Agent 每次操作前都会申请一份短期租约。用户接管后 generation 会递增，
 * 正在执行或尚未完成的旧租约随即失效，避免 AI 继续覆盖用户操作。
 */

export type BrowserController = 'agent' | 'idle' | 'user'

export interface BrowserControlError {
  code: 'BROWSER_AGENT_BUSY' | 'BROWSER_CONTROL_LOST' | 'BROWSER_USER_CONTROL'
  message: string
}

export interface BrowserControlSnapshot {
  controller: BrowserController
  busy: boolean
  generation: number
  label: string
  updatedAt: number
}

export type BrowserAgentLease =
  | {
      ok: true
      generation: number
    }
  | {
      ok: false
      error: BrowserControlError
    }

type BrowserControlListener = () => void

let snapshot: BrowserControlSnapshot = {
  controller: 'idle',
  busy: false,
  generation: 0,
  label: '浏览器待命',
  updatedAt: Date.now(),
}

const listeners = new Set<BrowserControlListener>()

function publish(patch: Partial<BrowserControlSnapshot>): void {
  snapshot = {
    ...snapshot,
    ...patch,
    updatedAt: Date.now(),
  }
  for (const listener of listeners) listener()
}

export function getBrowserControlSnapshot(): BrowserControlSnapshot {
  return snapshot
}

export function subscribeBrowserControl(listener: BrowserControlListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function userControlError(): BrowserControlError {
  return {
    code: 'BROWSER_USER_CONTROL',
    message: '用户已接管浏览器。请先点击浏览器工具栏中的“交给 AI”后继续操作。',
  }
}

/** 用户点击、聚焦页面或主动接管时调用。旧租约会立即失效。 */
export function takeOverBrowser(reason = '用户接管浏览器'): BrowserControlSnapshot {
  publish({
    controller: 'user',
    busy: false,
    generation: snapshot.generation + 1,
    label: reason,
  })
  return snapshot
}

/** 用户完成登录、验证码或手动操作后，把浏览器交还给 Agent。 */
export function releaseBrowserToAgent(reason = '已交给 AI'): BrowserControlSnapshot {
  publish({
    controller: 'agent',
    busy: false,
    generation: snapshot.generation + 1,
    label: reason,
  })
  return snapshot
}

/** 侧边栏关闭或页面卸载时调用，确保没有悬挂的 Agent 租约。 */
export function resetBrowserControl(reason = '浏览器已关闭'): BrowserControlSnapshot {
  publish({
    controller: 'idle',
    busy: false,
    generation: snapshot.generation + 1,
    label: reason,
  })
  return snapshot
}

/**
 * Agent 申请一次操作租约。
 *
 * 用户拥有控制权时直接拒绝；同一时刻只允许一个浏览器动作，
 * 避免 click/type/navigation 相互覆盖。
 */
export function acquireBrowserAgentLease(label: string): BrowserAgentLease {
  if (snapshot.controller === 'user') {
    return { ok: false, error: userControlError() }
  }
  if (snapshot.busy) {
    return {
      ok: false,
      error: {
        code: 'BROWSER_AGENT_BUSY',
        message: '浏览器正在执行上一步操作，请等待完成后再试。',
      },
    }
  }

  if (snapshot.controller !== 'agent') {
    snapshot = {
      ...snapshot,
      controller: 'agent',
      generation: snapshot.generation + 1,
    }
  }

  const generation = snapshot.generation
  publish({
    busy: true,
    label,
  })

  return { ok: true, generation }
}

/** 当前租约是否仍有效；用户接管后旧 generation 会失效。 */
export function isBrowserAgentLeaseCurrent(generation: number): boolean {
  return snapshot.controller === 'agent' && snapshot.generation === generation
}

export function finishBrowserAgentLease(generation: number, label = '等待下一步指令'): void {
  if (!isBrowserAgentLeaseCurrent(generation)) return
  publish({
    busy: false,
    label,
  })
}
