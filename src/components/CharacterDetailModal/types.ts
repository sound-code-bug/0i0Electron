/** 类型：剧情演绎 / 角色 */
export type CharacterCategory = 'dialogue' | 'character' | 'skill'

export interface Character {
  title: string
  desc: string
  images: string[]
  tags: string[]
  /** 剧情演绎 / 角色 */
  category: CharacterCategory
  stats: {
    chats: number
    likes: number
    rating: number
  }
  soul: string
  identity: string
  /** 性格描述 */
  personality?: string
  /** 第三人称旁白 */
  narration?: string
  /** 可供随机发送的开场白 */
  openingLines?: string[]
  /** 剧情参与角色 */
  participants?: Array<{
    id: number
    name: string
    avatar: string
    description: string
  }>
}
