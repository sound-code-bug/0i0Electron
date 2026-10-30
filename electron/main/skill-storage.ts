import fs from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import path from 'node:path'

export interface LocalSkillPayload {
  skillId: number
  createdByAgentId?: number
  name: string
  description?: string
  category?: string
  version?: string
  body?: string
  allowedTools?: string[]
  tags?: string[]
  source?: string
}

function safeSlug(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'skill'
}

function yamlString(value: string): string {
  return JSON.stringify(value)
}

export function buildSkillMarkdown(payload: LocalSkillPayload): string {
  const name = String(payload.name ?? '').trim() || '未命名技能'
  const description = String(payload.description ?? '').trim()
  const category = String(payload.category ?? 'skill').trim() || 'skill'
  const version = String(payload.version ?? '1.0.0').trim() || '1.0.0'
  const source = String(payload.source ?? 'custom').trim() || 'custom'
  const createdByAgentId = Math.max(
    0,
    Math.trunc(Number(payload.createdByAgentId) || 0),
  )
  const tags = Array.isArray(payload.tags)
    ? payload.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : []
  const allowedTools = Array.isArray(payload.allowedTools)
    ? payload.allowedTools.map((name) => String(name).trim()).filter(Boolean)
    : []
  const body = String(payload.body ?? '').trim() || description

  return [
    '---',
    `name: ${yamlString(name)}`,
    `description: ${yamlString(description)}`,
    `category: ${yamlString(category)}`,
    `version: ${yamlString(version)}`,
    `source: ${yamlString(source)}`,
    `created_by_agent_id: ${createdByAgentId || 'null'}`,
    `allowed_tools: [${allowedTools.map(yamlString).join(', ')}]`,
    `tags: [${tags.map(yamlString).join(', ')}]`,
    '---',
    '',
    `# ${name}`,
    '',
    body,
    '',
  ].join('\n')
}

export async function writeLocalSkill(
  root: string,
  payload: LocalSkillPayload,
): Promise<{ path: string; root: string }> {
  const id = Math.max(0, Math.trunc(Number(payload.skillId) || 0))
  if (!id) throw new Error('Skill ID 无效')

  const directory = path.join(root, `${id}-${safeSlug(payload.name)}`)
  const skillFile = path.join(directory, 'SKILL.md')
  const metadataFile = path.join(directory, 'skill.json')

  // Updating a skill may change its name and therefore its directory.
  // Keep exactly one directory for each skill ID.
  let entries: Dirent[]
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    entries = []
  }
  const prefix = `${id}-`
  const currentName = path.basename(directory)
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue
    if (entry.name === currentName) continue
    await fs.rm(path.join(root, entry.name), {
      recursive: true,
      force: true,
    })
  }

  await fs.mkdir(directory, { recursive: true })
  await fs.writeFile(skillFile, buildSkillMarkdown(payload), 'utf8')
  await fs.writeFile(
    metadataFile,
    JSON.stringify(
      {
        ...payload,
        skill_id: id,
        local_path: skillFile,
        saved_at: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  )
  return { path: skillFile, root }
}

export async function deleteLocalSkill(
  root: string,
  skillId: number,
): Promise<string[]> {
  const id = Math.max(0, Math.trunc(Number(skillId) || 0))
  if (!id) throw new Error('Skill ID 无效')

  let entries: Dirent[]
  try {
    entries = await fs.readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const removed: string[] = []
  const prefix = `${id}-`
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue
    const target = path.join(root, entry.name)
    await fs.rm(target, { recursive: true, force: true })
    removed.push(target)
  }
  return removed
}
