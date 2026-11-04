import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)
const PACKAGE_PATH = path.join(projectRoot, 'package.json')
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/

export const BUMP_TYPES = ['patch', 'minor', 'major']

export function isValidVersion(version) {
  return VERSION_PATTERN.test(String(version ?? '').trim())
}

/** 按 semver 递增主版本 / 次版本 / 修订号（忽略预发布段） */
export function bumpVersion(version, type) {
  const matched = String(version ?? '').trim().match(/^(\d+)\.(\d+)\.(\d+)/)
  if (!matched) {
    throw new Error(`当前版本号不是合法的 semver：${version}`)
  }
  let major = Number(matched[1])
  let minor = Number(matched[2])
  let patch = Number(matched[3])

  if (type === 'major') {
    major += 1
    minor = 0
    patch = 0
  } else if (type === 'minor') {
    minor += 1
    patch = 0
  } else if (type === 'patch') {
    patch += 1
  } else {
    throw new Error(`未知的递增类型：${type}（可选 patch / minor / major）`)
  }

  return `${major}.${minor}.${patch}`
}

export async function readPackageJson() {
  return JSON.parse(await fs.readFile(PACKAGE_PATH, 'utf8'))
}

export async function writePackageVersion(version) {
  const packageJson = await readPackageJson()
  if (packageJson.version === version) return packageJson
  packageJson.version = version
  await fs.writeFile(
    PACKAGE_PATH,
    `${JSON.stringify(packageJson, null, 2)}\n`,
    'utf8',
  )
  return packageJson
}

/**
 * 解析本次打包要用的版本号。
 *
 * 优先级：显式 --version > 环境变量 APP_VERSION > 按 --bump 递增 > 保持当前版本。
 * 只要最终版本和 package.json 不一致，就回写 package.json，
 * 让 electron-builder 的产物目录名、安装包文件名、Windows 资源版本、app.getVersion()
 * 全部跟着变（它们都以 package.json 的 version 为准）。
 */
export async function resolveVersion({
  explicitVersion = '',
  bump = '',
  env = process.env,
  dryRun = false,
} = {}) {
  const packageJson = await readPackageJson()
  const current = String(packageJson.version ?? '')
  const normalizedExplicit = String(explicitVersion || env.APP_VERSION || '').trim()

  let next = current
  let reason = 'keep'

  if (normalizedExplicit) {
    if (!isValidVersion(normalizedExplicit)) {
      throw new Error(`版本号格式不正确：${normalizedExplicit}（示例：1.2.3）`)
    }
    next = normalizedExplicit
    reason = 'explicit'
  } else if (bump) {
    next = bumpVersion(current, bump)
    reason = `bump:${bump}`
  }

  if (next !== current && !dryRun) {
    await writePackageVersion(next)
  }

  return { previous: current, version: next, reason }
}

// 允许直接执行：node scripts/version.mjs --bump patch [--dry-run] / --version x.y.z
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  const args = process.argv.slice(2)
  let bump = ''
  let explicitVersion = ''
  let dryRun = false

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--bump') bump = args[++index] ?? ''
    else if (arg.startsWith('--bump=')) bump = arg.slice('--bump='.length)
    else if (arg === '--version') explicitVersion = args[++index] ?? ''
    else if (arg.startsWith('--version=')) explicitVersion = arg.slice('--version='.length)
    else if (arg === '--dry-run') dryRun = true
  }

  resolveVersion({ explicitVersion, bump, dryRun })
    .then(({ previous, version, reason }) => {
      console.log(`version: ${previous} -> ${version} (${reason})${dryRun ? ' [dry-run]' : ''}`)
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    })
}
