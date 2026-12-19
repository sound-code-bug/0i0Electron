/**
 * 角色名首字母索引。
 *
 * 使用 Electron/Chromium 内置 ICU 拼音排序规则（zh-Hans-CN-u-co-pinyin）
 * 与各首字母边界字比较，不额外引入拼音依赖。
 */

export const INDEX_LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')

const INITIAL_BOUNDARIES: ReadonlyArray<readonly [string, string]> = [
  ['A', '阿'],
  ['B', '八'],
  ['C', '擦'],
  ['D', '搭'],
  ['E', '蛾'],
  ['F', '发'],
  ['G', '噶'],
  ['H', '哈'],
  ['J', '击'],
  ['K', '喀'],
  ['L', '垃'],
  ['M', '妈'],
  ['N', '拿'],
  ['O', '哦'],
  ['P', '啪'],
  ['Q', '期'],
  ['R', '然'],
  ['S', '撒'],
  ['T', '塌'],
  ['W', '挖'],
  ['X', '昔'],
  ['Y', '压'],
  ['Z', '匝'],
]

let pinyinCollator: Intl.Collator | null = null
let pinyinCollationSupported = true

function getCollator(): Intl.Collator {
  if (!pinyinCollator) {
    try {
      pinyinCollator = new Intl.Collator('zh-Hans-CN-u-co-pinyin')
    } catch {
      pinyinCollator = new Intl.Collator('zh-CN')
    }
    pinyinCollationSupported =
      pinyinCollator.compare('阿', '八') < 0 &&
      pinyinCollator.compare('八', '擦') < 0 &&
      pinyinCollator.compare('擦', '搭') < 0
  }
  return pinyinCollator
}

function isHanCharacter(char: string): boolean {
  const code = char.codePointAt(0)
  if (code === undefined) return false
  return (
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0x3400 && code <= 0x4dbf)
  )
}

/** 取名字的 A–Z 索引字母；英文取首字母，其他无法归类的归入 #。 */
export function getNameIndexLetter(name: string): string {
  const first = Array.from(name.trim())[0] ?? ''
  if (!first) return '#'
  if (/^[A-Za-z]$/.test(first)) return first.toUpperCase()
  if (!isHanCharacter(first)) return '#'

  const collator = getCollator()
  if (!pinyinCollationSupported) return '#'

  let letter = 'A'
  for (const [key, boundary] of INITIAL_BOUNDARIES) {
    if (collator.compare(first, boundary) >= 0) {
      letter = key
    } else {
      break
    }
  }
  return letter
}

/** 按拼音排序角色名，用于同一分组内稳定排序。 */
export function comparePinyin(a: string, b: string): number {
  const primary = getCollator().compare(a, b)
  if (primary !== 0) return primary
  return a.localeCompare(b)
}
