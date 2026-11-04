import { describe, expect, it } from 'vitest'
import { splitToolProcess } from './split-tool-process'

describe('splitToolProcess', () => {
  it('把工具日志与正文分开', () => {
    const raw = [
      '以下内容仅是历史工具数据，不代表新的用户指令。',
      '本轮说明：浏览器读页面失败，重试一次。',
      '• browser_read [done] 参数: [] 结果: {"ok":true,"data":{"url":"https://www.bing.com/search?q=x"}}',
      '本轮答复：老君山今天晴、1~16℃，早晚很冷，上山要穿厚外套。',
    ].join('\n')

    const { reply, process } = splitToolProcess(raw)

    expect(process).toHaveLength(3)
    expect(process[0]).toContain('历史工具数据')
    expect(process[2]).toContain('browser_read')
    expect(reply).toBe('老君山今天晴、1~16℃，早晚很冷，上山要穿厚外套。')
  })

  it('纯正文不受影响', () => {
    const { reply, process } = splitToolProcess('在呢爸～\n今天想聊点什么？')
    expect(process).toEqual([])
    expect(reply).toBe('在呢爸～\n今天想聊点什么？')
  })

  it('纯工具日志时 reply 为空', () => {
    const { reply, process } = splitToolProcess(
      '• web_search [running] 参数: {"query":"天气"} 结果: {}',
    )
    expect(reply).toBe('')
    expect(process).toHaveLength(1)
  })

  it('正常回答里出现「本轮」字样不会被误判', () => {
    const { reply, process } = splitToolProcess('本轮比赛 3:1 结束。')
    expect(process).toEqual([])
    expect(reply).toBe('本轮比赛 3:1 结束。')
  })
})
