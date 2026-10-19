import { describe, expect, it } from 'vitest'

import { extractFallbackChoices } from './fallback-choice'

describe('extractFallbackChoices', () => {
  it('parses the A/B options written as chat text', () => {
    const result = extractFallbackChoices(`
已分析，当前任务是生成提示词标题方案并等待用户选择。

现在提供两个方案供选择：

• **A: 代码审查助手**（专注代码逻辑、安全与可维护性检查）
• **B: 发布检查助手**（聚焦内容完整性、格式规范与发布前验证）

请选择其一，或输入自定义名称。
`)

    expect(result?.options).toHaveLength(2)
    expect(result?.options[0]).toMatchObject({
      id: 'A',
      label: '代码审查助手',
      description: '专注代码逻辑、安全与可维护性检查',
    })
    expect(result?.options[1].label).toBe('发布检查助手')
  })

  it('parses bullet-only options when the text asks the user to choose', () => {
    const result = extractFallbackChoices(`
给你两个方案：
- 代码审查助手（检查代码逻辑）
- 发布检查助手（检查发布风险）
`)

    expect(result?.options.map((option) => option.label)).toEqual([
      '代码审查助手',
      '发布检查助手',
    ])
  })

  it('does not turn an ordinary numbered tutorial into a choice card', () => {
    const result = extractFallbackChoices(`
步骤如下：
1. 打开设置
2. 选择主题
3. 保存配置
`)

    expect(result).toBeNull()
  })
})
