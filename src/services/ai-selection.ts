/**
 * AI 对话选择配置（角色 / 剧情 / 工具）本地存储。
 *
 * 在 characters 页面选择后写入，对话面板通过输入 / 菜单读取与切换，
 * 随对话请求注入 agent_id / skill_ids。
 */
export interface AiSelection {
  /** 选中的角色（agent） */
  agentId?: number
  agentName?: string
  /** 选中的剧情（场景） */
  sceneId?: number | string
  sceneName?: string
  sceneDescription?: string
  /** 选中的工具（技能） */
  skillIds: number[]
  skillNames: string[]
}

const STORAGE_KEY = 'ai-selection'

const EMPTY: AiSelection = { skillIds: [], skillNames: [] }

/** 读取选择配置（localStorage 缺失/损坏回退空值） */
export function loadSelection(): AiSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY }
    const parsed = JSON.parse(raw) as Partial<AiSelection>
    return {
      agentId: typeof parsed.agentId === 'number' ? parsed.agentId : undefined,
      agentName: typeof parsed.agentName === 'string' ? parsed.agentName : undefined,
      sceneId: parsed.sceneId,
      sceneName: typeof parsed.sceneName === 'string' ? parsed.sceneName : undefined,
      sceneDescription:
        typeof parsed.sceneDescription === 'string' ? parsed.sceneDescription : undefined,
      skillIds: Array.isArray(parsed.skillIds) ? parsed.skillIds.filter((n) => typeof n === 'number') : [],
      skillNames: Array.isArray(parsed.skillNames) ? parsed.skillNames.filter((s) => typeof s === 'string') : [],
    }
  } catch {
    return { ...EMPTY }
  }
}

/** 保存选择配置（合并覆盖） */
export function saveSelection(partial: Partial<AiSelection>): AiSelection {
  const next = { ...loadSelection(), ...partial }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 存储失败静默
  }
  return next
}

/** 直接保存完整配置（供函数式更新等场景，避免基于旧值的合并覆盖） */
export function saveSelectionRaw(next: AiSelection): AiSelection {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // 存储失败静默
  }
  return next
}

/** 清除选择配置 */
export function clearSelection(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 静默
  }
}
