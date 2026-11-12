/**
 * Computer Use 任务的本地控制信号。
 *
 * 任务在「电脑操作」页暂停/终止时写入 localStorage，执行循环在每一步前读取。
 * 跨页面同源可用，不依赖额外 IPC。
 */
const PAUSE_PREFIX = '0i0.computer.pause.'
const CANCEL_PREFIX = '0i0.computer.cancel.'

export function pauseComputerTask(taskId?: number): void {
  if (!taskId || typeof localStorage === 'undefined') return
  localStorage.setItem(`${PAUSE_PREFIX}${taskId}`, '1')
}

export function resumeComputerTask(taskId?: number): void {
  if (!taskId || typeof localStorage === 'undefined') return
  localStorage.removeItem(`${PAUSE_PREFIX}${taskId}`)
}

export function cancelComputerTask(taskId?: number): void {
  if (!taskId || typeof localStorage === 'undefined') return
  localStorage.setItem(`${CANCEL_PREFIX}${taskId}`, '1')
  localStorage.removeItem(`${PAUSE_PREFIX}${taskId}`)
}

export function isComputerTaskPaused(taskId?: number): boolean {
  if (!taskId || typeof localStorage === 'undefined') return false
  return localStorage.getItem(`${PAUSE_PREFIX}${taskId}`) === '1'
}

export function isComputerTaskCancelled(taskId?: number): boolean {
  if (!taskId || typeof localStorage === 'undefined') return false
  return localStorage.getItem(`${CANCEL_PREFIX}${taskId}`) === '1'
}

export function clearComputerTaskControl(taskId?: number): void {
  if (!taskId || typeof localStorage === 'undefined') return
  localStorage.removeItem(`${PAUSE_PREFIX}${taskId}`)
  localStorage.removeItem(`${CANCEL_PREFIX}${taskId}`)
}
