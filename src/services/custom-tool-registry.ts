import type { ToolResultPayload } from '@/services/api/client-chat'
import type { RuntimeToolDefinition } from '@/services/api/client-characters'

import { getRuntimeToolDefinitions } from '@/services/api/client-characters'
import { createInteraction } from '@/services/interaction-tools'

let runtimeTools: RuntimeToolDefinition[] = []

export async function loadCustomToolRegistry(): Promise<RuntimeToolDefinition[]> {
  const response = await getRuntimeToolDefinitions()
  runtimeTools = response.data?.data ?? []
  return runtimeTools
}

export function getCustomToolDefinitions(): unknown[] {
  return runtimeTools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }))
}

export function describeCustomTool(name: string, rawArgs: string): string | null {
  const tool = runtimeTools.find((item) => item.name === name)
  if (!tool) return null
  return `调用扩展：${tool.display_name}${rawArgs && rawArgs !== '{}' ? ` · ${rawArgs.slice(0, 80)}` : ''}`
}

export async function executeCustomTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: {
    conversationId?: string
    signal?: AbortSignal
    supportsInteraction?: boolean
  },
): Promise<ToolResultPayload | null> {
  const tool = runtimeTools.find((item) => item.name === call.name)
  if (!tool) return null
  const config = tool.execution_config ?? {}
  const apiUrl = String(config.api_url ?? '').trim()
  if (!apiUrl) {
    return result(call, { ok: false, error: '扩展 API 地址未配置' })
  }

  if (
    tool.execution_control?.requires_approval !== false &&
    context?.supportsInteraction !== false
  ) {
    const approval = await createInteraction(
      {
        id: `approval-${call.tool_call_id}`,
        toolCallId: call.tool_call_id,
        toolName: call.name,
        conversationId: context?.conversationId,
        kind: 'approval',
        title: `允许调用扩展「${tool.display_name}」？`,
        summary: '该操作会向外部 API 发送数据，请确认目标地址和参数。',
        fields: [
          { label: '请求方式', value: String(config.http_method ?? 'POST') },
          { label: 'API 地址', value: apiUrl, long: true },
          { label: '调用参数', value: call.arguments || '{}', long: true },
        ],
        options: [
          { id: 'allow_once', label: '允许本次调用', tone: 'primary' },
          { id: 'deny', label: '拒绝', tone: 'danger' },
        ],
        allowCustom: false,
        risk: 'medium',
        createdAt: Date.now(),
      },
      context?.signal,
    )
    if (!approval.approved) {
      return result(call, {
        ok: false,
        denied: true,
        error: approval.reason || '用户拒绝了扩展调用',
      })
    }
  } else if (
    tool.execution_control?.requires_approval !== false &&
    context?.supportsInteraction === false
  ) {
    return result(call, {
      ok: false,
      error: '当前会话没有审批界面，已阻止调用外部扩展',
    })
  }

  let args: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(call.arguments || '{}') as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>
    }
  } catch {
    return result(call, { ok: false, error: '扩展参数不是合法 JSON' })
  }

  const method = String(config.http_method || 'POST').toUpperCase()
  const headers = normalizeHeaders(config.headers)
  const requestParameters =
    config.request_parameters &&
    typeof config.request_parameters === 'object' &&
    !Array.isArray(config.request_parameters)
      ? (config.request_parameters as Record<string, unknown>)
      : {}
  let target = apiUrl
  let body: string | undefined
  const remainingArgs = { ...args }
  for (const [key, value] of Object.entries(remainingArgs)) {
    const marker = `{${key}}`
    if (!target.includes(marker)) continue
    target = target.replaceAll(marker, encodeURIComponent(String(value)))
    delete remainingArgs[key]
  }
  if (method === 'GET' || method === 'DELETE') {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries({
      ...requestParameters,
      ...remainingArgs,
    })) {
      if (value !== undefined && value !== null) query.set(key, String(value))
    }
    if ([...query.keys()].length > 0) {
      target += `${target.includes('?') ? '&' : '?'}${query.toString()}`
    }
  } else {
    headers['Content-Type'] ||= 'application/json'
    body = JSON.stringify({ ...requestParameters, ...remainingArgs })
  }

  const timeoutMs =
    Math.max(1, Number(tool.execution_control?.timeout_seconds ?? 30)) * 1000
  const retries = Math.max(0, Number(tool.execution_control?.max_retries ?? 0))
  let lastError = ''
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        target,
        { method, headers, body },
        timeoutMs,
        context?.signal,
      )
      const text = await response.text()
      const contentType = response.headers.get('content-type') || ''
      let payload: unknown = text
      if (contentType.includes('json')) {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = text
        }
      }
      if (!response.ok) {
        return result(call, {
          ok: false,
          status: response.status,
          error: `扩展 API 返回 HTTP ${response.status}`,
          data: payload,
        })
      }
      return result(call, {
        ok: true,
        status: response.status,
        data: payload,
      })
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      if (context?.signal?.aborted || attempt >= retries) break
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
    }
  }

  return result(call, { ok: false, error: lastError || '扩展调用失败' })
}

function normalizeHeaders(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      String(item),
    ]),
  )
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  const abort = () => controller.abort()
  externalSignal?.addEventListener('abort', abort, { once: true })
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
    externalSignal?.removeEventListener('abort', abort)
  }
}

function result(
  call: { tool_call_id: string; name: string; arguments: string },
  payload: Record<string, unknown>,
): ToolResultPayload {
  return {
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  }
}
