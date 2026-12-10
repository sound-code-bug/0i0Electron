import { describe, expect, it } from 'vitest'
import { stripImageMarkdownByUrl } from './markdown'

const URL = 'https://api.example.com/ai-generated/2026/1208/abc.png'

describe('stripImageMarkdownByUrl', () => {
  it('摘掉同一张图的 markdown，只留正文', () => {
    const source = `拍好了，看看喜不喜欢\n\n![图片](${URL})`
    expect(stripImageMarkdownByUrl(source, URL)).toBe('拍好了，看看喜不喜欢')
  })

  it('图片夹在段落中间时只摘图片本身', () => {
    const source = `上半句\n![图片](${URL})\n下半句`
    expect(stripImageMarkdownByUrl(source, URL)).toBe('上半句\n下半句')
  })

  it('别的图片和正文里的链接不受影响', () => {
    const other = 'https://api.example.com/ai-generated/2026/1208/zzz.png'
    const source = `看这两张\n![图片](${other})\n地址 ${URL} 在这里`
    expect(stripImageMarkdownByUrl(source, URL)).toBe(
      `看这两张\n![图片](${other})\n地址 ${URL} 在这里`,
    )
  })

  it('摘完不留多余空行', () => {
    const source = `第一段\n\n![图片](${URL})\n\n![图片](${URL})\n\n`
    expect(stripImageMarkdownByUrl(source, URL)).toBe('第一段')
  })

  it('没有目标地址时原样返回', () => {
    const source = '只有文字'
    expect(stripImageMarkdownByUrl(source, '')).toBe(source)
    expect(stripImageMarkdownByUrl(source, URL)).toBe(source)
  })
})
