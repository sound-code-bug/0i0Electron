export type GroupAvatarLayout =
  | 'single'
  | 'pair'
  | 'triangle'
  | 'grid-2x2'
  | 'grid-3x2'

export interface GroupAvatarPerson {
  key: string
  name: string
  icon: string
  initial?: string
  isUser?: boolean
}

export interface GroupAvatarCell extends GroupAvatarPerson {
  initial: string
  overflow?: number
}

export function isAvatarImageSource(value: string): boolean {
  const source = value.trim()
  if (!source) return false
  return (
    /^(https?:|data:|file:|blob:|\/)/i.test(source) ||
    /^attach\//i.test(source) ||
    /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(source)
  )
}

export function resolveGroupAvatarLayout(count: number): GroupAvatarLayout {
  if (count <= 1) return 'single'
  if (count === 2) return 'pair'
  if (count === 3) return 'triangle'
  if (count === 4) return 'grid-2x2'
  return 'grid-3x2'
}

/**
 * 群头像可见成员：
 * - 3 人（2 模型 + 用户）走三角形；
 * - 4 人 2×2，5–6 人 3×2；
 * - 超过 6 人时保留当前用户，前 5 个位置之外用 +N 汇总。
 */
export function buildGroupAvatarCells(
  people: GroupAvatarPerson[],
): GroupAvatarCell[] {
  const normalized: GroupAvatarCell[] = people.map((person) => ({
    ...person,
    initial:
      (person.initial ?? '').trim() ||
      Array.from(person.name.trim())[0] ||
      (person.isUser ? '我' : '角'),
  }))

  if (normalized.length <= 6) return normalized

  const userIndex = normalized.findIndex((person) => person.isUser)
  if (userIndex >= 0) {
    const user = normalized[userIndex]
    const others = normalized.filter((_, index) => index !== userIndex)
    return [
      ...others.slice(0, 4),
      user,
      {
        key: 'overflow',
        name: '',
        icon: '',
        initial: '',
        overflow: normalized.length - 5,
      },
    ]
  }

  return [
    ...normalized.slice(0, 5),
    {
      key: 'overflow',
      name: '',
      icon: '',
      initial: '',
      overflow: normalized.length - 5,
    },
  ]
}
