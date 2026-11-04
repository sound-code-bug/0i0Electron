import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  assertInstallerVersionMatches: vi.fn(),
  assertNsisInstaller: vi.fn(),
  fetch: vi.fn(),
  handle: vi.fn(),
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
  ipcMain: { handle: mocks.handle },
  net: { fetch: mocks.fetch },
  shell: { openPath: vi.fn() },
}))

vi.mock('./update-package', () => ({
  assertInstallerVersionMatches: mocks.assertInstallerVersionMatches,
  assertNsisInstaller: mocks.assertNsisInstaller,
}))

import { installPendingUpdateOnQuit, update } from './update'

let temporaryRoot = ''
let installerPath = ''

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    status,
  })
}

function latestResponse(data: Record<string, unknown> | null) {
  return jsonResponse({ data, info: '获取成功', status: 200 })
}

type CheckResult = {
  code?: string
  error?: string
  is_force?: boolean
  newVersion?: string
  update: boolean
  version: string
}

type UpdateEndpoints = { apiBase: string; attachBase: string }

const endpoints: UpdateEndpoints = {
  apiBase: 'https://example.com/Api',
  attachBase: 'https://example.com',
}

function checkHandler() {
  const call = mocks.handle.mock.calls.find(([channel]) => channel === 'update:check')
  if (!call) throw new Error('update:check handler 未注册')
  return call[1] as (event: unknown, endpoints: UpdateEndpoints) => Promise<CheckResult>
}

async function runCheck(): Promise<CheckResult> {
  return checkHandler()({}, endpoints)
}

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

  update({ webContents: { once: vi.fn() } } as unknown as Electron.BrowserWindow)
})

beforeEach(() => {
  mocks.fetch.mockReset()
  mocks.assertInstallerVersionMatches.mockReset()
  mocks.assertNsisInstaller.mockReset()
})

afterAll(async () => {
  await fs.rm(temporaryRoot, { force: true, recursive: true })
})

describe('update:check', () => {
  it('offers a newer, consistent installer to the renderer', async () => {
    mocks.fetch.mockResolvedValue(
      latestResponse({
        file_name: '0i0_1.2.0_Setup.exe',
        file_size: 123,
        install_url: '/attach/app/0i0_1.2.0_Setup.exe',
        is_force: 1,
        update_log: '修复若干问题',
        version: '1.2.0',
      }),
    )

    await expect(runCheck()).resolves.toEqual({
      file_name: '0i0_1.2.0_Setup.exe',
      file_size: 123,
      install_url: '/attach/app/0i0_1.2.0_Setup.exe',
      is_force: true,
      newVersion: '1.2.0',
      update: true,
      update_log: '修复若干问题',
      version: '1.0.0',
    })
    expect(mocks.assertInstallerVersionMatches).toHaveBeenCalledWith(
      '0i0_1.2.0_Setup.exe',
      '1.2.0',
    )
  })

  it('returns an actionable error instead of throwing when the installer version mismatches', async () => {
    mocks.fetch.mockResolvedValue(
      latestResponse({
        file_name: '0i0_1.2.0_Setup.exe',
        install_url: '/attach/app/0i0_1.2.0_Setup.exe',
        version: '1.2.12',
      }),
    )
    mocks.assertInstallerVersionMatches.mockImplementation(() => {
      throw new Error('更新包版本不一致：发布记录为 1.2.12，安装包文件名为 1.2.0。')
    })

    const result = await runCheck()

    expect(result.update).toBe(false)
    expect(result.code).toBe('package')
    expect(result.newVersion).toBe('1.2.12')
    expect(result.error).toContain('1.2.12')
  })

  it('does not validate the installer when the server version is not newer', async () => {
    mocks.fetch.mockResolvedValue(
      latestResponse({
        file_name: '0i0_0.9.0_Setup.exe',
        install_url: '/attach/app/0i0_0.9.0_Setup.exe',
        version: '1.0.0',
      }),
    )

    const result = await runCheck()

    expect(result.update).toBe(false)
    expect(result.error).toBeUndefined()
    expect(mocks.assertInstallerVersionMatches).not.toHaveBeenCalled()
  })

  it('reports a network failure without throwing', async () => {
    mocks.fetch.mockRejectedValue(new Error('net::ERR_CONNECTION_REFUSED'))

    const result = await runCheck()

    expect(result.update).toBe(false)
    expect(result.code).toBe('network')
    expect(result.error).toContain('检查更新失败')
  })

  it('treats a missing version record as no update', async () => {
    mocks.fetch.mockResolvedValue(latestResponse(null))

    await expect(runCheck()).resolves.toEqual({
      update: false,
      version: '1.0.0',
    })
  })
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
