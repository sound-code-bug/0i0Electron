export type SceneCategory = 'role' | 'plot' | 'skill'

export interface SceneItem {
  id: number
  name: string
  /** 技能的中文展示名 */
  display_name?: string
  /** 技能的英文调用名 */
  call_name?: string
  description: string
  image: string
  category: SceneCategory
  /** 使用量 */
  useCount: number
  /** 详情弹窗数据（role / plot 类型提供） */
  tags?: string[]
  soul?: string
  identity?: string
}
