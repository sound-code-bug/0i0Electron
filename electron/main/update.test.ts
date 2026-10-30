import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  assertInstallerVersionMatches: vi.fn(),
  assertNsisInstaller: vi.fn(),
  spawn: vi.fn(),
  userData: '',
}))

vi.mock('node:child_process', () => ({
  spawn: mocks.spawn,
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.userData,
    getVersion: () => '1.0.0',
    isPackaged: true,
    quit: vi.fn(),
  },
  ipcMain: { handle: vi.fn() },
  net: { fetch: vi.fn() },
  shell: { openPath: vi.fn() },
}))

vi.mock('./update-package', () => ({
  assertInstallerVersionMatches: mocks.assertInstallerVersionMatches,
  assertNsisInstaller: mocks.assertNsisInstaller,
}))

import { installPendingUpdateOnQuit } from './update'

let temporaryRoot = ''
let installerPath = ''

beforeAll(async () => {
  temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), '0i0-update-test-'))
  const pendingDirectory = path.join(temporaryRoot, 'pending-update')
  installerPath = path.join(pendingDirectory, '0i0_1.2.0_Setup.exe')
  await fs.mkdir(pendingDirectory, { recursive: true })
  await fs.writeFile(installerPath, '')
  await fs.writeFile(
    path.join(pendingDirectory, 'pending.json'),
    JSON.stringify({
      createdAt: new Date().toISOString(),
      fileName: path.basename(installerPath),
      filePath: installerPath,
      version: '1.2.0',
    }),
  )
  mocks.userData = temporaryRoot

  mocks.spawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
})

afterAll(async () => {
  await fs.rm(temporaryRoot, { force: true, recursive: true })
})

describe('installPendingUpdateOnQuit', () => {
  it('opens the visible NSIS installer for a downloaded update', async () => {
    await expect(installPendingUpdateOnQuit()).resolves.toBe(true)

    expect(mocks.assertInstallerVersionMatches).toHaveBeenCalledWith(
      path.basename(installerPath),
      '1.2.0',
    )
    expect(mocks.assertNsisInstaller).toHaveBeenCalledWith(installerPath)
    expect(mocks.spawn).toHaveBeenCalledTimes(1)
    expect(mocks.spawn).toHaveBeenCalledWith(
      installerPath,
      ['--updated', '--force-run'],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      },
    )
  })
})
