export interface Skill {
  id: number
  extension_key?: string
  extension_type?: 'skill' | 'tool'
  name: string
  /** 中文展示名：界面优先显示这个 */
  display_name?: string
  /** 英文调用名：程序引用、写进 SKILL.md 的名字 */
  call_name?: string
  /** 扩展图标（相对 attach 路径或完整 URL） */
  icon?: string
  category?: string
  description?: string
  owner?: string
  remark?: string
  source?: string
  tags?: string[]
  version?: string
  installed_count?: number
  rating?: number
  owned?: boolean
  publish_status?: string
  created_at?: string
}

/** 界面上该显示的名字：优先中文名，没有就退回调用名 */
export function skillLabel(skill: Pick<Skill, 'name' | 'display_name' | 'call_name'>): string {
  return skill.display_name?.trim() || skill.call_name?.trim() || skill.name
}

/** 程序该用的名字：优先调用名，没有就退回 name */
export function skillCallName(skill: Pick<Skill, 'name' | 'call_name'>): string {
  return skill.call_name?.trim() || skill.name
}

export function formatCount(value: number) {
  if (value >= 10000) return `${(value / 10000).toFixed(1)}万`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}
