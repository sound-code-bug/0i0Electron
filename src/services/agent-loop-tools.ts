import type { ToolResultPayload } from '@/services/api/client-chat'
import { getRuntimeTools } from '@/services/custom-tool-registry'
import {
  expandedCapabilityToolDefs,
  LOAD_CAPABILITY_TOOL_NAME,
} from '@/services/progressive-catalog'

export function toolNameOf(tool: unknown): string {
  if (!tool || typeof tool !== 'object') return ''
  const fn = (tool as { function?: { name?: unknown } }).function
  return fn ? String(fn.name ?? '').trim() : ''
}

function mergeToolDefinitions(current: unknown[], additions: unknown[]): unknown[] {
  if (additions.length === 0) return current
  const names = new Set(current.map(toolNameOf).filter(Boolean))
  const merged = [...current]
  for (const tool of additions) {
    const name = toolNameOf(tool)
    if (!name || names.has(name)) continue
    names.add(name)
    merged.push(tool)
  }
  return merged
}

const freshToolNames = new Set<string>()

/** 记录本轮刚创建的自建工具，下一轮立即补进工具集。 */
export function markFreshTool(name: string): void {
  const value = String(name ?? '').trim()
  if (value) freshToolNames.add(value)
}

/** 把本轮刚创建的自建工具补进下一轮请求。 */
export function appendSelfBuiltTools(tools: unknown[]): unknown[] {
  if (freshToolNames.size === 0) return tools
  const present = new Set(tools.map(toolNameOf).filter(Boolean))
  const additions = getRuntimeTools()
    .filter((tool) => freshToolNames.has(tool.name) && !present.has(tool.name))
    .map((tool) => ({
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }))
  return mergeToolDefinitions(tools, additions)
}

/**
 * 把 load_capability 已展开组的真实 schema 接回下一轮工具集。
 *
 * load 结果只回 {ok, key, tools:[工具名]}，不内嵌 schema；
 * 这里按 key 从 expandedCapabilityToolDefs 取定义（含 meta 组）——本地组表是唯一真源，
 * 结果里再带一份只会让同一组参数在上下文里重复出现。
 * 旧结果（中断恢复的历史工具结果）tools 里可能是内嵌的 schema 对象，
 * 那种情况直接用对象本身，兼容恢复链路。
 */
export function appendLoadedCapabilityTools(
  tools: unknown[],
  results: ToolResultPayload[],
): unknown[] {
  const additions: unknown[] = []
  for (const result of results) {
    if (result.name !== LOAD_CAPABILITY_TOOL_NAME) continue
    try {
      const payload = JSON.parse(result.content || '{}') as {
        ok?: unknown
        key?: unknown
        tools?: unknown
      }
      if (payload.ok === false) continue
      const embedded = Array.isArray(payload.tools)
        ? payload.tools.filter(
            (tool) => tool && typeof tool === 'object',
          )
        : []
      if (embedded.length > 0) {
        additions.push(...embedded)
        continue
      }
      let key = String(payload.key ?? '').trim()
      if (!key) {
        const args = JSON.parse(result.arguments || '{}') as {
          key?: unknown
        }
        key = String(args.key ?? '').trim()
      }
      if (key) additions.push(...expandedCapabilityToolDefs([key]))
    } catch {
      // 失败的工具结果由模型读取并自行修正，这里只负责接回合法 schema。
    }
  }
  return mergeToolDefinitions(tools, additions)
}
