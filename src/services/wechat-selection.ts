/**
 * 微信 ClawBot 对话角色本地选择。
 *
 * 与 App 内全局角色（ai-selection）相互独立：不设置时微信对话回退到
 * 全局角色选择，设置后微信入口始终使用该角色。
 */
export interface WechatSelection {
  agentId?: number
  agentName?: string
}

const STORAGE_KEY = 'wechat-agent-selection'

/** 读取微信对话角色选择（localStorage 缺失/损坏回退空值） */
export function loadWechatSelection(): WechatSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<WechatSelection>
    return {
      agentId: typeof parsed.agentId === 'number' ? parsed.agentId : undefined,
      agentName:
        typeof parsed.agentName === 'string' ? parsed.agentName : undefined,
    }
  } catch {
    return {}
  }
}

/** 保存微信对话角色选择（合并覆盖；传 undefined 表示清除对应字段） */
export function saveWechatSelection(
  partial: Partial<WechatSelection>,
): WechatSelection {
  const next = { ...loadWechatSelection(), ...partial }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 存储失败静默
  }
  return next
}
