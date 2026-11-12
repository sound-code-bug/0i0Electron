export type ComputerActionRisk = 'low' | 'medium' | 'high'

/**
 * 桌面动作分级：
 * - low：只读/观察
 * - medium：普通鼠标键盘操作
 * - high：启动程序、关闭窗口、写剪贴板、可能产生对外影响的操作
 *
 * computer_use 内部循环会按这个分级阻止未授权的高风险动作。
 */
export function riskForDesktopAction(
  action: string,
  args: Record<string, unknown> = {},
): ComputerActionRisk {
  const name = String(action ?? '').trim()
  if (['screenshot', 'ocr', 'list_windows', 'find_window', 'window_bounds', 'ui_tree', 'clipboard_read'].includes(name)) {
    return 'low'
  }
  if (name === 'launch_app') return 'high'
  if (name === 'window_action' && String(args.operation ?? '') === 'close') return 'high'
  if (name === 'clipboard_write') return 'high'
  if (name === 'wechat_send') return 'high'
  if (['click', 'type', 'key', 'drag', 'scroll', 'move', 'focus_window', 'window_action'].includes(name)) {
    return 'medium'
  }
  return 'medium'
}

export function isHighRiskAction(
  action: string,
  args: Record<string, unknown> = {},
): boolean {
  return riskForDesktopAction(action, args) === 'high'
}

export function riskLabel(risk: ComputerActionRisk): string {
  return risk === 'high' ? '高风险' : risk === 'medium' ? '普通操作' : '只读'
}
