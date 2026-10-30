import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { readLocalDocument } from './document-reader'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('local document reader', () => {
  it('reads markdown and source text', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-document-'))
    roots.push(root)
    const filePath = path.join(root, 'notes.md')
    await fs.writeFile(filePath, '# 本地笔记', 'utf8')

    await expect(readLocalDocument(filePath)).resolves.toEqual({
      content: '# 本地笔记',
      format: 'md',
    })
  })

  it('reports unsupported binary and legacy office formats clearly', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-document-'))
    roots.push(root)
    const xlsx = path.join(root, 'data.xlsx')
    const binary = path.join(root, 'image.bin')
    await fs.writeFile(xlsx, 'x')
    await fs.writeFile(binary, 'x')

    await expect(readLocalDocument(xlsx)).rejects.toThrow('暂不支持旧版')
    await expect(readLocalDocument(binary)).rejects.toThrow('暂不支持读取')
  })
})
