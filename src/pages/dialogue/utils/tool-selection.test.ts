import { describe, expect, it } from 'vitest'

import { selectDialogueToolGroups } from './tool-selection'

describe('dialogue tool selection', () => {
  it('does not send tools for plain roleplay chat', () => {
    expect(selectDialogueToolGroups('你今天心情怎么样？')).toEqual({
      browser: false,
      desktop: false,
      terminal: false,
      clientActions: false,
      interactions: false,
    })
  })

  it('enables browser tools for web requests', () => {
    expect(selectDialogueToolGroups('帮我搜一下最新的 AI 新闻')).toMatchObject({
      browser: true,
      clientActions: true,
      interactions: true,
    })
  })

  it('enables desktop tools for local files', () => {
    expect(selectDialogueToolGroups('读取桌面上的 report.csv')).toMatchObject({
      desktop: true,
      clientActions: true,
      interactions: true,
    })
  })

  it('enables terminal tools for command requests', () => {
    expect(selectDialogueToolGroups('在终端运行 npm test')).toMatchObject({
      terminal: true,
      clientActions: true,
      interactions: true,
    })
  })

  it('does not expose skill creation for plain roleplay chat', () => {
    expect(selectDialogueToolGroups('继续讲刚才的故事')).toMatchObject({
      clientActions: false,
    })
  })

  it('enables client actions for explicit setting changes', () => {
    expect(selectDialogueToolGroups('把主题切换成深色')).toMatchObject({
      clientActions: true,
      interactions: true,
    })
  })

  it('enables scheduled task tools for recurring work', () => {
    expect(
      selectDialogueToolGroups(
        '给你一个任务，定时查网上别人案例并生成升级方案',
      ),
    ).toMatchObject({
      browser: true,
      clientActions: true,
      interactions: true,
    })
  })

  it('keeps task tools available when confirming a scheduled result', () => {
    expect(selectDialogueToolGroups('确认这个执行方案')).toMatchObject({
      clientActions: true,
      interactions: true,
    })
  })
})
