import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  buildMemoryContext,
  ensureMemoryIndex,
  parseMemoryIndex,
  readMemoryByTitle,
  upsertMemoryIndexEntry,
} from './memory-index'

const roots: string[] = []

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-memory-index-'))
  roots.push(root)
  return root
}

async function writeNote(
  root: string,
  name: string,
  title: string,
  tags: string,
  body: string,
  created: string,
): Promise<void> {
  await fs.mkdir(path.join(root, '672'), { recursive: true })
  await fs.writeFile(
    path.join(root, '672', name),
    [
      '---',
      `title: "${title}"`,
      'type: memory',
      `tags: [${tags}]`,
      'agent_id: 672',
      'agent_name: "大肥鱼"',
      'importance: 3',
      `created: ${created}`,
      `updated: ${created}`,
      '---',
      '',
      `# ${title}`,
      '',
      body,
      '',
    ].join('\n'),
    'utf8',
  )
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('local memory index', () => {
  it('rebuilds one index row per note and injects only three recent bodies', async () => {
    const root = await createRoot()
    await writeNote(
      root,
      'oldest.md',
      '最早记忆',
      '旧事',
      'OLD_BODY_SHOULD_NOT_BE_INJECTED',
      '2026-10-01T08:00:00.000Z',
    )
    await writeNote(
      root,
      'third.md',
      '第三条',
      '测试',
      'THIRD_BODY',
      '2026-10-02T08:00:00.000Z',
    )
    await writeNote(
      root,
      'second.md',
      '第二条',
      '测试',
      'SECOND_BODY',
      '2026-10-03T08:00:00.000Z',
    )
    await writeNote(
      root,
      'newest.md',
      '最新记忆',
      '重要',
      'NEWEST_BODY',
      '2026-10-04T08:00:00.000Z',
    )

    const mtimes = [
      ['oldest.md', '2026-10-01T08:00:00.000Z'],
      ['third.md', '2026-10-02T08:00:00.000Z'],
      ['second.md', '2026-10-03T08:00:00.000Z'],
      ['newest.md', '2026-10-04T08:00:00.000Z'],
    ] as const
    for (const [name, time] of mtimes) {
      const date = new Date(time)
      await fs.utimes(path.join(root, '672', name), date, date)
    }

    const index = await ensureMemoryIndex(root)
    expect(parseMemoryIndex(index)).toHaveLength(4)
    expect(index).toContain('| 2026-10-01 | 旧事 | 最早记忆 |')

    const context = await buildMemoryContext(root, 3)
    expect(context.prompt).toContain(index.trim())
    expect(context.recentNotes).toHaveLength(3)
    expect(context.prompt).toContain('NEWEST_BODY')
    expect(context.prompt).toContain('SECOND_BODY')
    expect(context.prompt).toContain('THIRD_BODY')
    expect(context.prompt).not.toContain('OLD_BODY_SHOULD_NOT_BE_INJECTED')

    const old = await readMemoryByTitle(root, '最早记忆')
    expect(old?.content).toContain('OLD_BODY_SHOULD_NOT_BE_INJECTED')
  })

  it('keeps an updated note to a single index row', async () => {
    const root = await createRoot()
    await writeNote(
      root,
      'note.md',
      '常驻记忆',
      '旧标签',
      '正文',
      '2026-10-01T08:00:00.000Z',
    )
    const file = path.join(root, '672', 'note.md')
    const header = await fs.readFile(file, 'utf8')
    const note = {
      id: '672/note.md',
      title: '常驻记忆',
      content: '正文',
      tags: ['新标签'],
      agentId: 672,
      agentName: '大肥鱼',
      createdAt: '2026-10-01T08:00:00.000Z',
      updatedAt: '2026-10-31T08:00:00.000Z',
      filePath: file,
    }
    expect(header).toContain('常驻记忆')

    const index = await upsertMemoryIndexEntry(root, note, '常驻记忆')
    const entries = parseMemoryIndex(index).filter(
      (entry) => entry.title === '常驻记忆',
    )
    expect(entries).toEqual([
      {
        date: '2026-10-01',
        keywords: '新标签',
        title: '常驻记忆',
      },
    ])
  })
})
