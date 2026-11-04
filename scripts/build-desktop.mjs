import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyWindowsResources } from './apply-windows-resources.mjs'
import { resolveVersion } from './version.mjs'

const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const packageJson = JSON.parse(
  await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8'),
)
const builderCli = path.join(
  projectRoot,
  'node_modules',
  'electron-builder',
  'cli.js',
)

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

function runElectronBuilder(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [builderCli, ...args], {
      cwd: projectRoot,
      env,
      stdio: 'inherit',
    })

    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`electron-builder stopped by signal ${signal}`))
      } else if (code !== 0) {
        reject(new Error(`electron-builder exited with code ${code ?? 1}`))
      } else {
        resolve()
      }
    })
  })
}

async function ensureSkillDirectory(winUnpackedDir) {
  // 打包产物里保留一个空的 skill 目录（本地技能写入位置，与 exe 同级）。
  await fs.mkdir(path.join(winUnpackedDir, 'skill'), { recursive: true })
}

async function buildWindowsInstaller() {
  const outputRoot = path.join(
    projectRoot,
    'release',
    String(packageJson.version),
  )
  const winUnpackedDir = path.join(outputRoot, 'win-unpacked')
  const productName = String(packageJson.productName || packageJson.name)
  const executablePath = path.join(winUnpackedDir, `${productName}.exe`)

  // electron-builder 26.18 的 resedit 在部分 Windows 环境无法原地写 exe，
  // 因此先打包目录，再用临时文件替换的方式写入图标和版本信息。
  await runElectronBuilder([
    '--dir',
    '--config.win.signAndEditExecutable=false',
  ])
  await applyWindowsResources(
    executablePath,
    path.join(projectRoot, 'build', 'icon.ico'),
  )
  await ensureSkillDirectory(winUnpackedDir)

  const installerOutput = path.join(outputRoot, '.installer')
  await fs.rm(installerOutput, { recursive: true, force: true })

  try {
    await runElectronBuilder([
      '--prepackaged',
      winUnpackedDir,
      '--config.win.signAndEditExecutable=false',
      `--config.directories.output=${installerOutput}`,
    ])

    for (const entry of await fs.readdir(installerOutput, {
      withFileTypes: true,
    })) {
      if (
        entry.isFile() &&
        (/\.(?:exe|blockmap)$/i.test(entry.name) ||
          entry.name === 'latest.yml')
      ) {
        await fs.copyFile(
          path.join(installerOutput, entry.name),
          path.join(outputRoot, entry.name),
        )
      }
    }
  } finally {
    await fs.rm(installerOutput, { recursive: true, force: true })
  }
}

async function main() {
  // 版本参数由本脚本消费，不再透传给 electron-builder：
  //   --bump patch|minor|major  先递增 package.json 版本再打包
  //   --version x.y.z           直接指定本次版本
  //   --print-version           只输出最终版本号（供 CI / 上传脚本使用）
  const rawArgs = process.argv.slice(2)
  let bump = ''
  let explicitVersion = ''
  let printOnly = false
  const builderArgs = []

  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index]
    if (arg === '--bump') bump = rawArgs[++index] ?? ''
    else if (arg.startsWith('--bump=')) bump = arg.slice('--bump='.length)
    else if (arg === '--version') explicitVersion = rawArgs[++index] ?? ''
    else if (arg.startsWith('--version=')) explicitVersion = arg.slice('--version='.length)
    else if (arg === '--print-version') printOnly = true
    else builderArgs.push(arg)
  }

  const { previous, version, reason } = await resolveVersion({
    explicitVersion,
    bump,
    dryRun: printOnly,
  })
  packageJson.version = version
  console.log(`[build-desktop] version ${previous} -> ${version} (${reason})`)

  if (printOnly) {
    console.log(version)
    return
  }

  if (process.platform === 'win32' && builderArgs.length === 0) {
    await buildWindowsInstaller()
    return
  }

  await runElectronBuilder(builderArgs)

  if (process.platform === 'win32') {
    await ensureSkillDirectory(
      path.join(
        projectRoot,
        'release',
        String(packageJson.version),
        'win-unpacked',
      ),
    )
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
