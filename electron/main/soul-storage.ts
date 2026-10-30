import fs from 'node:fs/promises'
import path from 'node:path'

export interface SoulSnapshot {
  agentDir: string
  soulPath: string
  content: string
  createdFile: boolean
}

export interface SoulListItem {
  agentName: string
  soulPath: string
  content: string
  updatedAt: number
  fragmentCount: number
}

const SOUL_FILE = 'SOUL.md'
const LEGACY_SOUL_FILE = 'soul.md'
const MAX_SOUL_BYTES = 256 * 1024

/**
 * Agent 名称来自服务端，不能直接作为目录名。
 * 保留中文和常规字符，移除 Windows 非法字符及路径穿越片段。
 */
export function safeAgentFolderName(agentName: string): string {
  const normalized = String(agentName ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80)

  return normalized && normalized !== '.' && normalized !== '..'
    ? normalized
    : 'agent'
}

function soulPaths(root: string, agentName: string) {
  const agentDir = path.join(root, safeAgentFolderName(agentName))
  return {
    agentDir,
    soulPath: path.join(agentDir, SOUL_FILE),
    legacySoulPath: path.join(agentDir, LEGACY_SOUL_FILE),
  }
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function loadSoul(
  root: string,
  agentName: string,
  legacyAgentRoot?: string,
): Promise<SoulSnapshot> {
  const target = soulPaths(root, agentName)
  await fs.mkdir(target.agentDir, { recursive: true })

  const current =
    (await readIfExists(target.soulPath)) ??
    (await readIfExists(target.legacySoulPath))
  if (current !== null) {
    return {
      agentDir: target.agentDir,
      soulPath: target.soulPath,
      content: current,
      createdFile: false,
    }
  }

  if (legacyAgentRoot) {
    const legacyDir = path.join(
      legacyAgentRoot,
      safeAgentFolderName(agentName),
    )
    const legacyContent =
      (await readIfExists(path.join(legacyDir, SOUL_FILE))) ??
      (await readIfExists(path.join(legacyDir, LEGACY_SOUL_FILE)))
    if (legacyContent !== null) {
      await fs.writeFile(target.soulPath, legacyContent, 'utf8')
      return {
        agentDir: target.agentDir,
        soulPath: target.soulPath,
        content: legacyContent,
        createdFile: true,
      }
    }
  }

  await fs.writeFile(target.soulPath, '', { encoding: 'utf8', flag: 'wx' })
    .catch(async (error) => {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    })

  return {
    agentDir: target.agentDir,
    soulPath: target.soulPath,
    content: '',
    createdFile: true,
  }
}

export async function saveSoul(
  root: string,
  agentName: string,
  content: string,
): Promise<SoulSnapshot> {
  if (Buffer.byteLength(content, 'utf8') > MAX_SOUL_BYTES) {
    throw new Error('SOUL.md 超过 256 KB，无法保存')
  }

  const target = soulPaths(root, agentName)
  await fs.mkdir(target.agentDir, { recursive: true })
  const temporaryPath = `${target.soulPath}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temporaryPath, content, 'utf8')
  await fs.rename(temporaryPath, target.soulPath)

  return {
    agentDir: target.agentDir,
    soulPath: target.soulPath,
    content,
    createdFile: true,
  }
}

export async function listSouls(root: string): Promise<SoulListItem[]> {
  let entries
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const items: SoulListItem[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue

    const soulPath = path.join(root, entry.name, SOUL_FILE)
    const legacyPath = path.join(root, entry.name, LEGACY_SOUL_FILE)
    let selectedPath = soulPath
    let content = await readIfExists(soulPath)
    if (content === null) {
      selectedPath = legacyPath
      content = await readIfExists(legacyPath)
    }
    if (content === null) continue

    const stat = await fs.stat(selectedPath)
    items.push({
      agentName: entry.name,
      soulPath: selectedPath,
      content,
      updatedAt: stat.mtimeMs,
      fragmentCount: (content.match(/^##\s+/gm) ?? []).length,
    })
  }

  return items.sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function openSoulRoot(root: string): Promise<string> {
  await fs.mkdir(root, { recursive: true })
  return root
}
