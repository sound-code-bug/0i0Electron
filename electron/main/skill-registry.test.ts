import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { parsePluginManifest, parseSkillFile } from './skill-registry'

describe('real local SKILL.md parsing', () => {
  it('parses an installed Skill without loading it into the prompt', () => {
    const file = path.resolve(
      process.cwd(),
      'skill/uid-67433781/skills/program-api/SKILL.md',
    )
    const content = readFileSync(file, 'utf8')
    const parsed = parseSkillFile(content, 'program-api')

    expect(parsed.name).toBe('平台接口操作')
    expect(parsed.desc).toContain('接口')
    expect(parsed.body).toContain('load_skill')
  })

  it('keeps plugin name and description available as model candidates', () => {
    const parsed = parsePluginManifest(
      JSON.stringify({
        id: 'desktop-control',
        name: '桌面控制',
        description: '查看屏幕、运行程序并操作本机窗口',
        tools: ['desktop_screenshot', 'desktop_act'],
      }),
      'desktop-control',
    )

    expect(parsed.name).toBe('桌面控制')
    expect(parsed.desc).toContain('操作本机窗口')
  })
})
