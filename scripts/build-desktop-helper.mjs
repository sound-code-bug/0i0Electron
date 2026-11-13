import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const buildScript = path.join(
  root,
  'electron',
  'main',
  'desktop-control',
  'helper',
  'build.ps1',
)

if (process.platform !== 'win32') {
  console.log('[desktop-helper] skipped: Windows only')
  process.exit(0)
}

const result = spawnSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    buildScript,
  ],
  { cwd: root, stdio: 'inherit' },
)

if (result.status !== 0) {
  throw new Error(
    `[desktop-helper] build failed with exit code ${result.status ?? 'null'}`,
  )
}
