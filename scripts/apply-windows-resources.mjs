import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit'

const projectRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
)
const packageJson = JSON.parse(
  await fs.readFile(path.join(projectRoot, 'package.json'), 'utf8'),
)

function numericVersion(version) {
  const parts = String(version)
    .split('.')
    .slice(0, 4)
    .map((part) => Number.parseInt(part, 10) || 0)
  while (parts.length < 4) parts.push(0)
  return parts.join('.')
}

async function replaceFileAtomically(filePath, contents) {
  const directory = path.dirname(filePath)
  const fileName = path.basename(filePath)
  const nonce = `${process.pid}-${Date.now()}`
  const temporaryPath = path.join(directory, `.${fileName}.${nonce}.tmp`)
  const backupPath = path.join(directory, `.${fileName}.${nonce}.bak`)

  await fs.writeFile(temporaryPath, contents)
  await fs.rename(filePath, backupPath)

  try {
    await fs.rename(temporaryPath, filePath)
    await fs.rm(backupPath, { force: true })
  } catch (error) {
    await fs.rename(backupPath, filePath).catch(() => {})
    await fs.rm(temporaryPath, { force: true }).catch(() => {})
    throw error
  }
}

export async function applyWindowsResources(exePath, iconPath) {
  const executable = NtExecutable.from(await fs.readFile(exePath))
  const resources = NtExecutableResource.from(executable)
  const iconFile = Data.IconFile.from(await fs.readFile(iconPath))
  const productName = String(packageJson.productName || packageJson.name)
  const version = String(packageJson.version)
  const language = { lang: 0x0409, codepage: 1200 }

  Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    1,
    language.lang,
    iconFile.icons.map((icon) => icon.data),
  )

  const versionInfos = Resource.VersionInfo.fromEntries(resources.entries)
  const versionInfo =
    versionInfos[0] ?? Resource.VersionInfo.createEmpty()

  versionInfo.setStringValues(language, {
    FileDescription: productName,
    InternalName: productName,
    OriginalFilename: `${productName}.exe`,
    ProductName: productName,
  })
  versionInfo.setFileVersion(numericVersion(version), language.lang)
  versionInfo.setProductVersion(numericVersion(version), language.lang)
  versionInfo.setStringValue(language, 'FileVersion', version)
  versionInfo.setStringValue(language, 'ProductVersion', version)
  versionInfo.outputToResourceEntries(resources.entries)

  resources.outputResource(executable)
  await replaceFileAtomically(
    exePath,
    Buffer.from(executable.generate()),
  )
}

const exePath = process.argv[2]
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun && exePath) {
  const iconPath =
    process.argv[3] || path.join(projectRoot, 'build', 'icon.ico')
  await applyWindowsResources(path.resolve(exePath), path.resolve(iconPath))
  console.log(`Applied Windows icon and version metadata: ${exePath}`)
}
