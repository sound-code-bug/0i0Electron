import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  ipcMain: { handle: vi.fn() },
  shell: { openPath: vi.fn() },
}))

import {
  listLocalMemoryNotes,
  saveLocalMemoryNote,
} from './memory-notes'

const roots: string[] = []
const previousVault = process.env.OI0_MEMORY_VAULT

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-memory-notes-'))
  roots.push(root)
  process.env.OI0_MEMORY_VAULT = root
  return root
}

beforeEach(() => {
  process.env.OI0_MEMORY_VAULT = ''
})

afterEach(async () => {
  process.env.OI0_MEMORY_VAULT = previousVault
  await Promise.all(
    roots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('local memory notes', () => {
  it('appends a saved note to 索引.md and does not list the index as a note', async () => {
    const root = await createRoot()
    const saved = await saveLocalMemoryNote({
      title: '喜欢的饮料',
      content: '用户喜欢无糖乌龙茶。',
      tags: ['偏好', '饮食'],
      agentId: 672,
      agentName: '大肥鱼',
    })

    const index = await fs.readFile(path.join(root, '索引.md'), 'utf8')
    expect(index).toContain('| 日期 | 关键词 | 笔记标题 |')
    expect(index).toContain('偏好、饮食')
    expect(index).toContain('喜欢的饮料')

    const notes = await listLocalMemoryNotes()
    expect(notes.map((note) => note.title)).toEqual(['喜欢的饮料'])

    await saveLocalMemoryNote({
      localId: saved.id,
      title: '喜欢的饮料',
      content: '用户最近更喜欢无糖乌龙茶。',
      tags: ['偏好', '饮食'],
      agentId: 672,
      agentName: '大肥鱼',
    })
    const updatedIndex = await fs.readFile(path.join(root, '索引.md'), 'utf8')
    expect(
      updatedIndex
        .split(/\r?\n/)
        .filter((line) => line.includes('| 喜欢的饮料 |')),
    ).toHaveLength(1)
  })
})
