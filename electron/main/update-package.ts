import fs from 'node:fs/promises'
import path from 'node:path'

const NSIS_MARKER = Buffer.from('Nullsoft', 'ascii')
const INSTALLER_HEADER_BYTES = 2 * 1024 * 1024

export function isNsisInstallerHeader(header: Buffer): boolean {
  return header.includes(NSIS_MARKER)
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
