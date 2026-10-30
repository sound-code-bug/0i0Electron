import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  buildSkillMarkdown,
  deleteLocalSkill,
  writeLocalSkill,
} from './skill-storage'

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
      createdByAgentId: 672,
      name: '摄像头检查',
      description: '检查本机摄像头',
      category: '设备',
      version: '1.0.0',
      body: '当用户询问摄像头状态时，执行终端查询。',
      allowedTools: ['terminal_exec', 'desktop_read_file'],
      tags: ['摄像头', '设备'],
      source: 'custom',
    })

    expect(content).toContain('name: "摄像头检查"')
    expect(content).toContain('created_by_agent_id: 672')
    expect(content).toContain(
      'allowed_tools: ["terminal_exec", "desktop_read_file"]',
    )
    expect(content).toContain('tags: ["摄像头", "设备"]')
    expect(content).toContain('当用户询问摄像头状态时，执行终端查询。')
  })

  it('writes SKILL.md and metadata below the local skill directory', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-skill-'))
    tempRoots.push(root)

    const saved = await writeLocalSkill(root, {
      skillId: 7,
      createdByAgentId: 672,
      name: 'demo skill',
      description: 'demo',
      body: 'Run the demo workflow.',
      allowedTools: ['terminal_exec'],
    })

    expect(saved.path).toBe(
      path.join(root, '7-demo-skill', 'SKILL.md'),
    )
    await expect(fs.readFile(saved.path, 'utf8')).resolves.toContain(
      'Run the demo workflow.',
    )
    const metadata = JSON.parse(
      await fs.readFile(
        path.join(root, '7-demo-skill', 'skill.json'),
        'utf8',
      ),
    ) as { allowedTools?: string[] }
    expect(metadata.allowedTools).toEqual(['terminal_exec'])
  })

  it('removes only the matching skill directory', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-skill-'))
    tempRoots.push(root)
    await writeLocalSkill(root, {
      skillId: 7,
      name: 'delete me',
      body: 'demo',
    })
    await writeLocalSkill(root, {
      skillId: 70,
      name: 'keep me',
      body: 'demo',
    })

    const removed = await deleteLocalSkill(root, 7)

    expect(removed).toHaveLength(1)
    await expect(
      fs.access(path.join(root, '70-keep-me', 'SKILL.md')),
    ).resolves.toBeUndefined()
    await expect(
      fs.access(path.join(root, '7-delete-me', 'SKILL.md')),
    ).rejects.toThrow()
  })

  it('removes a stale directory when a skill is renamed', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-skill-'))
    tempRoots.push(root)
    await writeLocalSkill(root, {
      skillId: 7,
      name: 'old name',
      body: 'old',
    })
    await writeLocalSkill(root, {
      skillId: 7,
      name: 'new name',
      body: 'new',
    })

    await expect(
      fs.access(path.join(root, '7-old-name')),
    ).rejects.toThrow()
    await expect(
      fs.access(path.join(root, '7-new-name', 'SKILL.md')),
    ).resolves.toBeUndefined()
  })
})
