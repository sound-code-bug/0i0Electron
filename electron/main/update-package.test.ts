import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  assertNsisInstaller,
  assertInstallerVersionMatches,
  isNsisInstallerHeader,
  versionFromInstallerFileName,
} from './update-package'

const tempRoots: string[] = []

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }),
    ),
  )
})

describe('update package validation', () => {
  it('extracts the version from an electron-builder installer name', () => {
    expect(versionFromInstallerFileName('0i0_1.2.0_Setup.exe')).toBe('1.2.0')
    expect(versionFromInstallerFileName('0i0-1.2.1-Setup.exe')).toBe('1.2.1')
  })

  it('rejects a package whose filename version differs from the release', () => {
    expect(() =>
      assertInstallerVersionMatches('0i0_1.2.0_Setup.exe', '1.2.1'),
    ).toThrow('更新包版本不一致')
  })

  it('accepts a matching package version', () => {
    expect(() =>
      assertInstallerVersionMatches('0i0_1.2.1_Setup.exe', 'v1.2.1'),
    ).not.toThrow()
  })

  it('recognizes an NSIS installer marker', () => {
    const header = Buffer.alloc(200_000)
    Buffer.from('NullsoftInst').copy(header, 143_292)

    expect(isNsisInstallerHeader(header)).toBe(true)
  })

  it('rejects a plain Electron executable', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-update-'))
    tempRoots.push(root)
    const filePath = path.join(root, 'electron-vite-react.exe')
    await fs.writeFile(filePath, 'electron chromium executable')

    await expect(assertNsisInstaller(filePath)).rejects.toThrow(
      '不是 NSIS 安装程序',
    )
  })

  it('rejects a non-exe package', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-update-'))
    tempRoots.push(root)
    const filePath = path.join(root, '0i0_1.2.0_Setup.zip')
    await fs.writeFile(filePath, 'NullsoftInst')

    await expect(assertNsisInstaller(filePath)).rejects.toThrow(
      '必须是 NSIS 安装程序',
    )
  })
})
