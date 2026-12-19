import { describe, expect, it } from 'vitest'
import { comparePinyin, getNameIndexLetter } from './pinyin-index'

describe('getNameIndexLetter', () => {
  it('按拼音首字母归类常见中文角色名', () => {
    expect(getNameIndexLetter('阿秋')).toBe('A')
    expect(getNameIndexLetter('八两')).toBe('B')
    expect(getNameIndexLetter('蔡明溪')).toBe('C')
    expect(getNameIndexLetter('大肥鱼')).toBe('D')
    expect(getNameIndexLetter('二狗')).toBe('E')
    expect(getNameIndexLetter('顾清岚')).toBe('G')
    expect(getNameIndexLetter('陆沉舟')).toBe('L')
    expect(getNameIndexLetter('墨白')).toBe('M')
    expect(getNameIndexLetter('念一')).toBe('N')
    expect(getNameIndexLetter('沈砚辞')).toBe('S')
    expect(getNameIndexLetter('唐可可')).toBe('T')
    expect(getNameIndexLetter('未央')).toBe('W')
    expect(getNameIndexLetter('小满')).toBe('X')
    expect(getNameIndexLetter('夜弦')).toBe('Y')
    expect(getNameIndexLetter('周书瑶')).toBe('Z')
  })

  it('英文取首字母，其他归入 #', () => {
    expect(getNameIndexLetter('alice')).toBe('A')
    expect(getNameIndexLetter('  Bob')).toBe('B')
    expect(getNameIndexLetter('123')).toBe('#')
    expect(getNameIndexLetter('☆星')).toBe('#')
    expect(getNameIndexLetter('')).toBe('#')
  })
})

describe('comparePinyin', () => {
  it('按拼音顺序排列角色名', () => {
    const names = ['周书瑶', '阿秋', '墨白', '蔡明溪']
    expect([...names].sort(comparePinyin)).toEqual([
      '阿秋',
      '蔡明溪',
      '墨白',
      '周书瑶',
    ])
  })
})
