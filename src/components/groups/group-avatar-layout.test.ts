import { describe, expect, it } from 'vitest'
import {
  buildGroupAvatarCells,
  resolveGroupAvatarLayout,
} from './group-avatar-layout'

function models(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    key: `model-${index + 1}`,
    name: `角色${index + 1}`,
    icon: '',
  }))
}

const user = { key: 'current-user', name: '我', icon: '', isUser: true }

describe('group avatar layout', () => {
  it('2 个模型 + 1 个用户 = 3 人三角形', () => {
    const cells = buildGroupAvatarCells([...models(2), user])
    expect(cells).toHaveLength(3)
    expect(cells[2].isUser).toBe(true)
    expect(resolveGroupAvatarLayout(3)).toBe('triangle')
  })

  it('3 个模型 + 1 个用户 = 4 人 2×2', () => {
    expect(resolveGroupAvatarLayout(buildGroupAvatarCells([...models(3), user]).length)).toBe(
      'grid-2x2',
    )
  })

  it('4–5 个模型 + 1 个用户 = 5–6 人 3×2', () => {
    expect(buildGroupAvatarCells([...models(4), user])).toHaveLength(5)
    expect(resolveGroupAvatarLayout(5)).toBe('grid-3x2')
    expect(buildGroupAvatarCells([...models(5), user])).toHaveLength(6)
    expect(resolveGroupAvatarLayout(6)).toBe('grid-3x2')
  })

  it('超过 6 人保留当前用户并用 +N 汇总', () => {
    const cells = buildGroupAvatarCells([...models(7), user])
    expect(cells).toHaveLength(6)
    expect(cells[4].isUser).toBe(true)
    expect(cells[5].overflow).toBe(3)
  })
})
