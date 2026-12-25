import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { parsePluginManifest, parseSkillFile, SkillRegistry } from './skill-registry'

it('reads nested skill documents but rejects plugin files and links outside the skill', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'skill-registry-'))
  const skill = path.join(root, 'skills', 'inspect')
  const plugin = path.join(root, 'plugins', 'example')
  try {
    await mkdir(path.join(skill, 'refs'), { recursive: true })
    await mkdir(plugin, { recursive: true })
    await writeFile(path.join(skill, 'SKILL.md'), '---\nname: inspect\ndescription: Example\n---\nRead notes')
    await writeFile(path.join(skill, 'refs', 'notes.md'), 'reference')
    await writeFile(path.join(plugin, 'plugin.json'), JSON.stringify({ name: 'example', description: 'Example' }))
    await symlink(plugin, path.join(skill, 'linked'), 'junction')
    const registry = new SkillRegistry(root, 'test')
    const snapshot = await registry.refresh()
    const pluginId = snapshot.entries.find((item) => item.kind === 'plugin')!.id
    await expect(registry.readResource('inspect', 'refs/notes.md')).resolves.toMatchObject({ content: 'reference' })
    await expect(registry.readResource(pluginId, 'plugin.json')).rejects.toThrow('只能读取技能子文件')
    await expect(registry.readResource('inspect', 'linked/plugin.json')).rejects.toThrow('路径不能越过技能目录')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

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
