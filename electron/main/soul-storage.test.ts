import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  listSouls,
  loadSoul,
  safeAgentFolderName,
  saveSoul,
} from './soul-storage'

const tempRoots: string[] = []

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-soul-'))
  tempRoots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('soul storage', () => {
  it('stores each agent soul in its own SOUL.md file', async () => {
    const root = await createRoot()

    const saved = await saveSoul(
      root,
      '大肥鱼',
      '# 大肥鱼\n\n## 身份\n0i0 的 Agent\n\n## 性格\n直接、可靠',
    )

    expect(saved.soulPath).toBe(path.join(root, '大肥鱼', 'SOUL.md'))
    expect(await fs.readFile(saved.soulPath, 'utf8')).toContain('直接、可靠')

    const loaded = await loadSoul(root, '大肥鱼')
    expect(loaded.content).toContain('0i0 的 Agent')

    const items = await listSouls(root)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      agentName: '大肥鱼',
      fragmentCount: 2,
    })
  })

  it('migrates the legacy agent soul without reading skill files', async () => {
    const root = await createRoot()
    const soulRoot = path.join(root, 'soul')
    const legacyRoot = path.join(root, 'agent')
    const legacyDir = path.join(legacyRoot, '旧角色')
    await fs.mkdir(legacyDir, { recursive: true })
    await fs.writeFile(
      path.join(legacyDir, 'soul.md'),
      '# 旧角色\n\n## 身份\n旧版灵魂',
      'utf8',
    )

    const loaded = await loadSoul(soulRoot, '旧角色', legacyRoot)

    expect(loaded.content).toContain('旧版灵魂')
    expect(loaded.soulPath).toBe(
      path.join(soulRoot, '旧角色', 'SOUL.md'),
    )
    expect(loaded.soulPath).not.toContain(`${path.sep}skill${path.sep}`)
  })

  it('keeps hostile agent names inside the soul root', async () => {
    const root = await createRoot()
    const folder = safeAgentFolderName('..\\..\\outside/SOUL')
    const resolved = path.resolve(root, folder)

    expect(folder).not.toBe('..')
    expect(path.relative(root, resolved).startsWith('..')).toBe(false)

    const saved = await saveSoul(root, '..\\..\\outside/SOUL', '# safe')
    expect(path.relative(root, saved.soulPath).startsWith('..')).toBe(false)
  })
})
