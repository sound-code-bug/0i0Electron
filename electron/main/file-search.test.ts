import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { searchDesktopFiles } from './file-search'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('desktop file search', () => {
  it('finds matching files recursively and filters extensions', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-search-'))
    roots.push(root)
    await fs.mkdir(path.join(root, 'reports'), { recursive: true })
    await fs.writeFile(
      path.join(root, 'reports', 'weekly-report.md'),
      '# report',
    )
    await fs.writeFile(
      path.join(root, 'reports', 'weekly-report.pdf'),
      'pdf',
    )
    await fs.writeFile(path.join(root, 'other.txt'), 'other')

    const found = await searchDesktopFiles({
      roots: [root],
      query: 'weekly report',
      extensions: ['md'],
    })

    expect(found.files).toHaveLength(1)
    expect(found.files[0]?.name).toBe('weekly-report.md')
  })

  it('does not traverse dependency directories', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-search-'))
    roots.push(root)
    await fs.mkdir(path.join(root, 'node_modules'), { recursive: true })
    await fs.writeFile(
      path.join(root, 'node_modules', 'hidden-report.md'),
      '# hidden',
    )

    const found = await searchDesktopFiles({
      roots: [root],
      query: 'hidden report',
    })

    expect(found.files).toEqual([])
  })
})
