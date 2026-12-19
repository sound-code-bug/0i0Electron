import type { ToolResultPayload } from '@/services/api/client-chat'
import { getRuntimeTools } from '@/services/custom-tool-registry'
import { LOAD_CAPABILITY_TOOL_NAME } from '@/services/progressive-catalog'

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
 * `load_capability` 的结果里带有真实工具 schema。
 *
 * 这些 schema 必须在下一轮重新进入工具集，主模型才能直接调用；
 * 否则它只会在目录里“看见”工具，手里仍然没有可执行函数。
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
        tools?: unknown
      }
      if (payload.ok === false || !Array.isArray(payload.tools)) continue
      additions.push(...payload.tools)
    } catch {
      // 失败的工具结果由模型读取并自行修正，这里只负责接回合法 schema。
    }
  }
  return mergeToolDefinitions(tools, additions)
}
