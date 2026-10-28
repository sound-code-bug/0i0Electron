import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

const env = { ...process.env }

for (const key of ['http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY']) {
  const value = env[key]
  if (value && !/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    env[key] = `http://${value}`
  }
}

// GitHub release downloads are unavailable on some networks; use the mirror
// while keeping the local Electron distribution from node_modules.
env.ELECTRON_BUILDER_BINARIES_MIRROR ||=
  'https://npmmirror.com/mirrors/electron-builder-binaries/'
env.npm_config_electron_builder_binaries_mirror ||=
  env.ELECTRON_BUILDER_BINARIES_MIRROR

const command = process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder'
const child = spawn(command, process.argv.slice(2), {
  env,
  shell: process.platform === 'win32',
  stdio: 'inherit',
})

child.once('error', (error) => {
  console.error(error)
  process.exit(1)
})

child.once('exit', async (code, signal) => {
  if (signal) {
    console.error(`electron-builder stopped by signal ${signal}`)
    process.exit(1)
  }
  if (code === 0) {
    // 打包产物里保留一个空的 skill 目录（本地技能写入位置，与 exe 同级）。
    try {
      const pkg = JSON.parse(
        await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8'),
      )
      await fs.mkdir(
        path.join(projectRoot, 'release', String(pkg.version), 'win-unpacked', 'skill'),
        { recursive: true },
      )
    } catch (error) {
      console.error('failed to create skill directory in build output', error)
    }
  }
  process.exit(code ?? 1)
})
