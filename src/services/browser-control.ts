/**
 * 侧边栏浏览器的控制权状态。
 *
 * Agent 每次操作前都会申请一份短期租约。控制权变化后 generation 会递增，
 * 正在执行或尚未完成的旧租约随即失效，避免 AI 继续覆盖用户操作。
 * 浏览器 skill 可用后，首次操作会从 idle 自动切换到 agent，无需额外接管步骤。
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
    message: '浏览器控制权正在切换，请稍后重试。',
  }
}

/** 控制权切换时调用。旧租约会立即失效。 */
export function takeOverBrowser(reason = '控制权已变更'): BrowserControlSnapshot {
  publish({
    controller: 'user',
    busy: false,
    generation: snapshot.generation + 1,
    label: reason,
  })
  return snapshot
}

/** 恢复 Agent 自动控制。 */
export function releaseBrowserToAgent(reason = '自动控制已恢复'): BrowserControlSnapshot {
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

/** 当前租约是否仍有效；控制权切换后旧 generation 会失效。 */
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
