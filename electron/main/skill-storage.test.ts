import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { buildSkillMarkdown, writeLocalSkill } from './skill-storage'

const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('local skill storage', () => {
  it('builds a SKILL.md with complete front matter and body', () => {
    const content = buildSkillMarkdown({
      skillId: 12,
      name: '摄像头检查',
      description: '检查本机摄像头',
      category: '设备',
      version: '1.0.0',
      body: '当用户询问摄像头状态时，执行终端查询。',
      tags: ['摄像头', '设备'],
      source: 'custom',
    })

    expect(content).toContain('name: "摄像头检查"')
    expect(content).toContain('tags: ["摄像头", "设备"]')
    expect(content).toContain('当用户询问摄像头状态时，执行终端查询。')
  })

  it('writes SKILL.md and metadata below the local skill directory', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-skill-'))
    tempRoots.push(root)

    const saved = await writeLocalSkill(root, {
      skillId: 7,
      name: 'demo skill',
      description: 'demo',
      body: 'Run the demo workflow.',
    })

    expect(saved.path).toBe(
      path.join(root, '7-demo-skill', 'SKILL.md'),
    )
    await expect(fs.readFile(saved.path, 'utf8')).resolves.toContain(
      'Run the demo workflow.',
    )
    await expect(
      fs.readFile(path.join(root, '7-demo-skill', 'skill.json'), 'utf8'),
    ).resolves.toContain('"skill_id": 7')
  })
})
