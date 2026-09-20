import { spawn } from 'node:child_process'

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

child.once('exit', (code, signal) => {
  if (signal) {
    console.error(`electron-builder stopped by signal ${signal}`)
    process.exit(1)
  }
  process.exit(code ?? 1)
})
