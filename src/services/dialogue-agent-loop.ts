import type { AgentToolContext } from '@/services/agent-tools'
import { executeAgentTool } from '@/services/agent-tools'
import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  appendLoadedCapabilityTools,
  appendSelfBuiltTools,
} from '@/services/agent-loop-tools'
import {
  capabilityToolNames,
  localCapabilityKeys,
} from '@/services/capability-groups'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'
import {
  buildAvailableSkillCandidates,
  buildProgressiveTools,
  loadedToolNames,
  type LocalSkillCandidate,
} from '@/services/progressive-catalog'
import {
  applyToolRoundBudget,
  compactToolResultContent,
  completePendingToolResults,
} from '@/pages/dialogue/utils/tool-loop'

/**
 * 角色对话与群聊共用的 Agent 循环底层。
 *
 * 两侧只在「谁在说话、怎么展示」上不同；技能目录、渐进式工具集、
 * 工具执行上下文、工具结果压缩和续轮收尾必须走同一套实现，避免群聊
 * 再次退化成另一套简化链路。
 */

interface SkillRoundOptions {
  localSkills?: LocalSkillCandidate[]
}

const SKILL_CATALOG_TTL_MS = 30 * 1000
const skillCatalogCache = new Map<string, { at: number; options: SkillRoundOptions }>()
const watchedSkillUids = new Set<string>()

export function clearSkillCatalogCache(): void {
  skillCatalogCache.clear()
}

function watchSkillRegistry(uid: string): void {
  if (watchedSkillUids.has(uid)) return
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  if (!api || typeof api.onRegistryChanged !== 'function') return
  watchedSkillUids.add(uid)
  try {
    api.onRegistryChanged(() => {
      skillCatalogCache.delete(uid)
    })
  } catch {
    // 订阅失败不影响本轮读取；缓存仍会在 TTL 到期后刷新。
  }
}

/**
 * 技能目录（Level 0）：本地注册表是磁盘目录，服务端看不到。
 *
 * 每轮请求只上报 id + 一句话描述；完整 SKILL.md 由模型通过 load_skill
 * 按需读取。缓存 30 秒，注册表热更新会主动失效。
 */
export async function buildSkillCatalogForRound(): Promise<SkillRoundOptions> {
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  const uid = getActiveSkillUserUid()
  if (!api?.getRegistry || !uid) return {}
  watchSkillRegistry(uid)
  const cached = skillCatalogCache.get(uid)
  if (cached && Date.now() - cached.at < SKILL_CATALOG_TTL_MS) {
    return cached.options
  }
  try {
    const result = await api.getRegistry(uid)
    if (!result.ok || result.data?.ownerUid !== uid || getActiveSkillUserUid() !== uid) return {}
    const options = {
      localSkills: buildAvailableSkillCandidates(result.data.entries),
    }
    skillCatalogCache.set(uid, { at: Date.now(), options })
    return options
  } catch {
    return {}
  }
}

export function collectExpandedCapabilityKeys(
  tools: unknown[],
  availableTools: unknown[],
): string[] {
  const names = loadedToolNames(tools)
  const keys: string[] = []
  for (const key of localCapabilityKeys()) {
    const groupNames = capabilityToolNames([key])
    // 已展开的 schema 本身就是证据：load_capability 执行时已经按
    // availableTools 做过权限过滤，下一轮不能再要求 availableTools
    // 里也有这些工具才承认展开——实测 available 池与展开结果不一致时，
    // voice/media 工具会被这里整组丢掉，模型取了工具却拿不到。
    if (groupNames.some((name) => names.has(name))) {
      keys.push(key)
    }
  }
  return keys
}

/**
 * 从 load_capability 的成功结果里提取已展开的能力组 key。
 *
 * 这是跨轮保持展开状态的权威来源：调用方把 key 累积起来，每轮
 * compose 时显式传入，不再靠「当前工具集里有没有组内工具」反推。
 * 反推在工具被映射成 tool_ids / 内联 schema 拆分后很容易断链。
 */
export function extractLoadedCapabilityKeys(
  results: ReadonlyArray<ToolResultPayload>,
): string[] {
  const keys: string[] = []
  for (const result of results) {
    if (result.name !== 'load_capability') continue
    try {
      const payload = JSON.parse(result.content || '{}') as {
        ok?: unknown
        key?: unknown
        tools?: unknown
      }
      if (payload.ok === false) continue
      const key = String(payload.key ?? '').trim()
      if (key && Array.isArray(payload.tools) && payload.tools.length > 0) {
        if (!keys.includes(key)) keys.push(key)
        continue
      }
      // 旧结果没有 key 字段时，从 arguments 里取模型传的 key。
      const args = JSON.parse(result.arguments || '{}') as { key?: unknown }
      const argKey = String(args.key ?? '').trim()
      if (argKey && !keys.includes(argKey)) keys.push(argKey)
    } catch {
      // 解析失败的结果不产生展开状态，模型会看到失败并自行修正。
    }
  }
  return keys
}

/**
 * 把完整工具目录收口成渐进式目录：只保留元工具、常驻组和已展开组的
 * 真实 schema。模型需要其它工具时先 load_capability 展开。
 */
export function composeProgressiveToolset(
  tools: unknown[],
  _round: number,
  availableTools: unknown[] = tools,
  expandedCapabilityKeys: string[] = [],
): unknown[] {
  const expanded = Array.from(
    new Set([
      ...expandedCapabilityKeys,
      ...collectExpandedCapabilityKeys(tools, availableTools),
    ]),
  )
  return buildProgressiveTools({
    selectedCapabilityKeys: [],
    expandedCapabilityKeys: expanded,
    availableTools,
    allowedTools: availableTools,
  })
}

/** 每轮请求前的统一工具装配：补进刚创建的工具，再保持已展开能力组。 */
export function buildAgentRoundTools(
  toolsForRequest: unknown[],
  availableTools: unknown[],
  round: number,
  expandedCapabilityKeys: string[] = [],
): unknown[] {
  return composeProgressiveToolset(
    appendSelfBuiltTools(toolsForRequest),
    round,
    availableTools,
    expandedCapabilityKeys,
  )
}

export interface BuildAgentToolContextInput {
  conversationId?: string
  exposedTools?: unknown[]
  availableTools?: unknown[]
  agentId?: number
  agentName?: string
  agentAvatar?: string
  isGroup?: boolean
  userText?: string
  userImages?: string[]
  currentUserImages?: string[]
  userImageRefs?: Array<{ type: string; image: string }>
  historyImages?: Array<{ type: string; url: string }>
  signal?: AbortSignal
  supportsInteraction?: boolean
}

/** 单聊和群聊共用的本地工具执行上下文。 */
export function buildAgentToolContext(
  input: BuildAgentToolContextInput,
): AgentToolContext {
  return {
    conversationId: input.conversationId,
    exposedTools: input.exposedTools,
    availableTools: input.availableTools,
    agentId: input.agentId,
    agentName: input.agentName,
    agentAvatar: input.agentAvatar,
    isGroup: input.isGroup,
    userText: input.userText,
    userImages: input.userImages,
    currentUserImages: input.currentUserImages,
    userImageRefs: input.userImageRefs,
    historyImages: input.historyImages,
    signal: input.signal,
    supportsInteraction: input.supportsInteraction,
  }
}

/** 执行工具并把异常转成标准工具结果，避免续轮停在 pending 状态。 */
export async function executeAgentToolCall(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: AgentToolContext,
): Promise<ToolResultPayload> {
  try {
    return await executeAgentTool(call, context)
  } catch (error) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
    }
  }
}

export interface FinalizeAgentToolRoundInput {
  pendingCalls: ReadonlyArray<{
    tool_call_id: string
    name: string
    arguments: string
  }>
  results: ReadonlyArray<ToolResultPayload>
  toolsForRequest: unknown[]
  budgetChars?: number
}

/**
 * 一轮本地工具执行结束后的统一收口：
 * 1. 补齐缺失结果（防止服务端一直停在 pending_tool_calls）；
 * 2. 压缩回传模型的正文并做整轮预算；
 * 3. 把 load_capability 返回的 schema 接回下一轮工具集。
 */
export function finalizeAgentToolRound(
  input: FinalizeAgentToolRoundInput,
): {
  toolResults: ToolResultPayload[]
  toolsForRequest: unknown[]
  expandedCapabilityKeys: string[]
} {
  const completed = completePendingToolResults(
    input.pendingCalls,
    input.results,
  )
  const compacted = completed.map((result) => ({
    ...result,
    content: compactToolResultContent(result.content, result.name),
  }))
  const toolResults = applyToolRoundBudget(compacted, input.budgetChars)
  const toolsForRequest = appendLoadedCapabilityTools(
    input.toolsForRequest,
    completed,
  )
  const expandedCapabilityKeys = extractLoadedCapabilityKeys(completed)
  if (expandedCapabilityKeys.length > 0) {
    // 排查「取了工具下一轮却没有」：展开组与接回的工具名都打出来。
    console.info('[dialogue-tools] capability expanded', {
      keys: expandedCapabilityKeys,
      tools: [...loadedToolNames(toolsForRequest)],
    })
  }
  return { toolResults, toolsForRequest, expandedCapabilityKeys }
}

export function toolResultSucceeded(content: string): boolean {
  try {
    const payload = JSON.parse(content) as { ok?: unknown }
    return payload?.ok !== false
  } catch {
    return false
  }
}

/** 只有明确声明 ok:false 才算失败，兼容返回纯文本的工具。 */
export function toolResultFailed(content: string): boolean {
  try {
    const payload = JSON.parse(content) as { ok?: unknown }
    return payload?.ok === false
  } catch {
    return false
  }
}
