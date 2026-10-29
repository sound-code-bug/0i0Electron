import fs from 'node:fs/promises'
import path from 'node:path'

const NSIS_MARKER = Buffer.from('Nullsoft', 'ascii')
const INSTALLER_HEADER_BYTES = 2 * 1024 * 1024
const INSTALLER_VERSION_PATTERN = /(?:^|[_-])v?(\d+\.\d+\.\d+)(?:[_-]|\.)/i

export function isNsisInstallerHeader(header: Buffer): boolean {
  return header.includes(NSIS_MARKER)
}

export function versionFromInstallerFileName(fileName: string): string | null {
  const match = path.basename(fileName || '').match(INSTALLER_VERSION_PATTERN)
  return match?.[1] ?? null
}

/**
 * 后端发布记录和实际安装包文件名必须指向同一个版本。
 * 版本不一致会让客户端升级后仍被判定为旧版本，从而反复安装。
 */
export function assertInstallerVersionMatches(
  fileName: string,
  version: string,
): void {
  const declaredVersion = String(version || '')
    .trim()
    .replace(/^v/i, '')
  const packageVersion = versionFromInstallerFileName(fileName)

  if (!declaredVersion || !packageVersion) return
  if (packageVersion !== declaredVersion) {
    throw new Error(
      `更新包版本不一致：发布记录为 ${declaredVersion}，安装包文件名为 ${packageVersion}。请重新上传对应版本的 Setup.exe。`,
    )
  }
}

/**
 * electron-builder 的 NSIS 安装器包含 Nullsoft 标记。
 * win-unpacked 下直接运行的主程序是普通 Electron 可执行文件，不能用于静默升级。
 */
export async function assertNsisInstaller(filePath: string): Promise<void> {
  if (path.extname(filePath).toLowerCase() !== '.exe') {
    throw new Error('Windows 更新包必须是 NSIS 安装程序（.exe）')
  }

  const handle = await fs.open(filePath, 'r')
  try {
    const header = Buffer.allocUnsafe(INSTALLER_HEADER_BYTES)
    const { bytesRead } = await handle.read(
      header,
      0,
      header.length,
      0,
    )

    if (!isNsisInstallerHeader(header.subarray(0, bytesRead))) {
      throw new Error(
        '更新包不是 NSIS 安装程序。请发布 electron-builder 生成的 Setup.exe，不要发布 win-unpacked 目录中的主程序 exe。',
      )
    }
  } finally {
    await handle.close()
  }
}
