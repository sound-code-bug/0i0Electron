import fs from 'node:fs/promises'
import path from 'node:path'
import { safeStorage } from 'electron'

/**
 * 本地灵魂（SOUL.md）的加密存储。
 *
 * 规则：
 * - 落盘一律加密（`SOUL.enc`），用系统凭据（Windows DPAPI）加密，
 *   换账号 / 换机器打不开；只有当前客户端能解。
 * - 明文 `SOUL.md` 只在迁移前存在；迁移成功后立即删除，只留加密备份。
 * - 加解密对调用方透明：loadSoul 返回明文，saveSoul 接收明文。
 */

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
const ENCRYPTED_FILE = 'SOUL.enc'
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
    soulPath: path.join(agentDir, ENCRYPTED_FILE),
    legacySoulPath: path.join(agentDir, LEGACY_SOUL_FILE),
    plainPath: path.join(agentDir, SOUL_FILE),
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

async function readBufferIfExists(file: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function encryptionReady(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

/** 读加密文件；系统加密不可用或文件损坏时抛错，绝不静默返回空 */
async function readEncrypted(file: string): Promise<string> {
  const buffer = await readBufferIfExists(file)
  if (buffer === null) return ''
  if (!encryptionReady()) {
    throw new Error('系统加密不可用，无法读取本地设定')
  }

  return safeStorage.decryptString(buffer)
}

/** 原子写入加密文件，并把旧文件备份为 SOUL.enc.bak */
async function writeEncrypted(file: string, content: string): Promise<void> {
  if (!encryptionReady()) {
    throw new Error('系统加密不可用，无法保存本地设定')
  }
  const buffer = safeStorage.encryptString(content)
  await fs.mkdir(path.dirname(file), { recursive: true })

  const existing = await readBufferIfExists(file)
  if (existing !== null) {
    await fs.writeFile(`${file}.bak`, existing)
  }

  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temporary, buffer)
  await fs.rename(temporary, file)
}

/** 读内容：优先加密文件；没有则回退到明文（迁移前） */
async function readSoulContent(target: ReturnType<typeof soulPaths>): Promise<{
  content: string | null
  encrypted: boolean
  selectedPath: string
}> {
  const encrypted = await readBufferIfExists(target.soulPath)
  if (encrypted !== null) {
    return {
      content: await readEncrypted(target.soulPath),
      encrypted: true,
      selectedPath: target.soulPath,
    }
  }

  const plainPath = (await readIfExists(target.plainPath)) !== null
    ? target.plainPath
    : null
  const legacyPath = plainPath === null && (await readIfExists(target.legacySoulPath)) !== null
    ? target.legacySoulPath
    : null
  const matched = plainPath ?? legacyPath
  if (matched !== null) {
    return {
      content: (await readIfExists(matched)) ?? '',
      encrypted: false,
      selectedPath: matched,
    }
  }

  return { content: null, encrypted: false, selectedPath: target.soulPath }
}

export async function loadSoul(
  root: string,
  agentName: string,
  legacyAgentRoot?: string,
): Promise<SoulSnapshot> {
  const target = soulPaths(root, agentName)
  await fs.mkdir(target.agentDir, { recursive: true })

  const current = await readSoulContent(target)
  if (current.content !== null) {
    return {
      agentDir: target.agentDir,
      soulPath: target.soulPath,
      content: current.content,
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
      await writeEncrypted(target.soulPath, legacyContent)
      return {
        agentDir: target.agentDir,
        soulPath: target.soulPath,
        content: legacyContent,
        createdFile: true,
      }
    }
  }

  // 没有任何内容时不创建明文文件，返回空设定；真正写入时才生成加密文件。
  return {
    agentDir: target.agentDir,
    soulPath: target.soulPath,
    content: '',
    createdFile: false,
  }
}

export async function saveSoul(
  root: string,
  agentName: string,
  content: string,
): Promise<SoulSnapshot> {
  if (Buffer.byteLength(content, 'utf8') > MAX_SOUL_BYTES) {
    throw new Error('本地设定超过 256 KB，无法保存')
  }

  const target = soulPaths(root, agentName)
  await writeEncrypted(target.soulPath, content)

  return {
    agentDir: target.agentDir,
    soulPath: target.soulPath,
    content,
    createdFile: true,
  }
}

/**
 * 把历史上的明文 SOUL.md 迁成加密文件。
 *
 * 迁移顺序：写加密文件 → 解密校验 → 校验通过才删明文。
 * 任何一步失败都保留明文，避免用户人设丢失。
 */
export async function migrateSouls(root: string): Promise<number> {
  let migrated = 0
  let entries
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch {
    return 0
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const target = soulPaths(root, entry.name)
    const plain =
      (await readIfExists(target.plainPath)) ??
      (await readIfExists(target.legacySoulPath))
    if (plain === null) continue

    try {
      const existing = await readSoulContent(target)
      if (existing.content !== null && existing.encrypted) {
        // 已有加密文件：明文是历史残留，删掉
        await fs.unlink(target.plainPath).catch(() => {})
        await fs.unlink(target.legacySoulPath).catch(() => {})
        continue
      }

      // 迁移时顺手去掉“可直接编辑”的旧提示，避免误导
      const cleaned = plain.replace(
        /<!--\s*可直接编辑本文件[^>]*-->\s*/u,
        '<!-- 本文件由客户端加密保存，请通过对话或客户端修改。 -->\n',
      )
      await writeEncrypted(target.soulPath, cleaned)
      const verified = await readEncrypted(target.soulPath)
      if (verified !== cleaned) {
        throw new Error('迁移校验失败')
      }
      await fs.unlink(target.plainPath).catch(() => {})
      await fs.unlink(target.legacySoulPath).catch(() => {})
      migrated += 1
    } catch (error) {
      // 迁移失败保留明文，下次启动再试
      console.warn('[soul] migrate failed', entry.name, error)
    }
  }

  return migrated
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

    const target = soulPaths(root, entry.name)
    let content: string | null = null
    try {
      content = (await readSoulContent(target)).content
    } catch (error) {
      console.warn('[soul] decrypt failed', entry.name, error)
      continue
    }
    if (content === null) continue

    const stat = await fs.stat(
      (await readBufferIfExists(target.soulPath)) !== null
        ? target.soulPath
        : target.plainPath,
    ).catch(() => null)

    items.push({
      agentName: entry.name,
      soulPath: target.soulPath,
      content,
      updatedAt: stat?.mtimeMs ?? 0,
      fragmentCount: (content.match(/^##\s+/gm) ?? []).length,
    })
  }

  return items.sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function openSoulRoot(root: string): Promise<string> {
  await fs.mkdir(root, { recursive: true })
  return root
}
