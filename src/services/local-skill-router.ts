import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  routeLocalSkill,
  type SkillRouterData,
} from '@/services/api/client-skill-router'
import type {
  LoadedLocalSkill,
  SkillRegistryEntry,
  SkillRegistrySnapshot,
} from '@/types/skill-tools'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

export const LOCAL_SKILL_CONFIDENCE_THRESHOLD = 0.8

export const LOCAL_SKILL_TOOL = {
  type: 'function',
  function: {
    name: 'load_local_skill',
    description:
      '读取客户端本地技能注册表中某个技能的完整 SKILL.md。'
      + '只有当前消息明确匹配技能目录中的条目时才调用；返回正文后严格按正文执行。',
    parameters: {
      type: 'object',
      properties: {
        skill_id: {
          type: 'string',
          description: '本地技能目录中列出的 id',
        },
      },
      required: ['skill_id'],
    },
  },
} as const

export type LocalSkillRouteAction = 'load' | 'fallback' | 'none'

export interface LocalSkillRoutingResult {
  action: LocalSkillRouteAction
  decision?: SkillRouterData
  selected?: SkillRegistryEntry
  context?: string
  catalog?: string
}

export function gateLocalSkillDecision(
  decision: SkillRouterData,
  availableSkillIds: Iterable<string>,
  confidenceThreshold = LOCAL_SKILL_CONFIDENCE_THRESHOLD,
): { action: LocalSkillRouteAction; selectedId?: string } {
  const choice = String(decision.choice ?? '').trim()
  if (!choice || choice === 'other') return { action: 'none' }
  if (decision.degraded) return { action: 'fallback' }

  const available = new Set(availableSkillIds)
  if (!available.has(choice)) return { action: 'fallback' }
  if (Number(decision.confidence) >= confidenceThreshold) {
    return { action: 'load', selectedId: choice }
  }
  return { action: 'fallback' }
}

function oneLine(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

export function buildLocalSkillCatalog(entries: SkillRegistryEntry[]): string {
  const available = entries.filter((entry) => entry.status === 'available')
  if (available.length === 0) return ''
  return [
    '可用本地能力（plugin 扩展能力，skill 指导任务）：',
    ...available.map(
      (entry) =>
        `- kind=${entry.kind} | id=${entry.id} | 名称=${oneLine(entry.name)} | 说明=${oneLine(entry.desc)}`,
    ),
  ].join('\n')
}

export function buildLocalSkillContext(skill: LoadedLocalSkill): string {
  return [
    `能力类型：${skill.kind === 'plugin' ? 'plugin' : 'skill'}`,
    `能力 ID：${skill.id}`,
    `能力名称：${skill.name}`,
    `定义文件：${skill.path}`,
    `能力目录：${skill.directory}`,
    skill.resources.length > 0
      ? `目录内资源：${skill.resources.join('、')}`
      : '目录内资源：无',
    '',
    skill.content,
  ].join('\n')
}

async function currentRegistry(): Promise<SkillRegistrySnapshot | null> {
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  if (!api?.getRegistry) return null
  const userUid = getActiveSkillUserUid()
  if (!userUid) return null
  const result = await api.getRegistry(userUid)
  return result.ok && result.data ? result.data : null
}

export async function prepareLocalSkillRouting(
  message: string,
): Promise<LocalSkillRoutingResult> {
  const snapshot = await currentRegistry().catch(() => null)
  const availableEntries =
    snapshot?.entries.filter(
      (entry) => entry.status === 'available' && entry.kind === 'skill',
    ) ?? []
  if (availableEntries.length === 0) return { action: 'none' }
  const routing = snapshot?.config?.routing
  if (routing?.skillAutoMatch === false) return { action: 'none' }
  const fallbackToMainModel = routing?.fallbackToMainModel !== false

  const catalog = buildLocalSkillCatalog(availableEntries)
  let decision: SkillRouterData
  try {
    decision = await routeLocalSkill(
      message,
      availableEntries.map((entry) => ({
        id: entry.id,
        name: entry.name,
        description: entry.desc,
        kind: entry.kind,
      })),
      routing?.routerTimeoutMs ?? 3000,
    )
  } catch {
    return fallbackToMainModel
      ? { action: 'fallback', catalog }
      : { action: 'none' }
  }

  const gate = gateLocalSkillDecision(
    decision,
    availableEntries.map((entry) => entry.id),
    routing?.confidenceThreshold ?? LOCAL_SKILL_CONFIDENCE_THRESHOLD,
  )
  if (gate.action === 'none') return { action: 'none', decision }
  if (gate.action !== 'load' || !gate.selectedId) {
    return fallbackToMainModel
      ? { action: 'fallback', decision, catalog }
      : { action: 'none', decision }
  }

  const selected = availableEntries.find((entry) => entry.id === gate.selectedId)
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  const userUid = getActiveSkillUserUid()
  if (!selected || !api?.loadRegistrySkill || !userUid) {
    return fallbackToMainModel
      ? { action: 'fallback', decision, catalog }
      : { action: 'none', decision }
  }

  try {
    const loaded = await api.loadRegistrySkill(selected.id, userUid)
    if (!loaded.ok || !loaded.data) {
      return fallbackToMainModel
        ? { action: 'fallback', decision, catalog }
        : { action: 'none', decision }
    }
    return {
      action: 'load',
      decision,
      selected,
      context: buildLocalSkillContext(loaded.data),
    }
  } catch {
    return fallbackToMainModel
      ? { action: 'fallback', decision, catalog }
      : { action: 'none', decision }
  }
}

export async function executeLoadLocalSkillTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const done = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  let skillId = ''
  try {
    const parsed = JSON.parse(call.arguments || '{}') as { skill_id?: unknown }
    skillId = String(parsed.skill_id ?? '').trim()
  } catch {
    return done({ ok: false, error: '工具参数不是合法 JSON' })
  }
  if (!skillId) return done({ ok: false, error: '缺少 skill_id' })

  const api = typeof window === 'undefined' ? undefined : window.skillTools
  const userUid = getActiveSkillUserUid()
  if (!api?.loadRegistrySkill || !userUid) {
    return done({ ok: false, error: '本地技能注册表仅在桌面客户端可用' })
  }
  try {
    const result = await api.loadRegistrySkill(skillId, userUid)
    if (!result.ok || !result.data) {
      return done({ ok: false, error: result.error || '读取技能失败' })
    }
    const skill = result.data
    return done({
      ok: true,
      id: skill.id,
      name: skill.name,
      description: skill.desc,
      path: skill.path,
      directory: skill.directory,
      resources: skill.resources,
      content: skill.content,
    })
  } catch (error) {
    return done({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
