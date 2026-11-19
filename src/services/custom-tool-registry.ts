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

/** 当前已加载的扩展工具（含自建工具），供重名检查与调试使用。 */
export function getRuntimeTools(): RuntimeToolDefinition[] {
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

  // 脚本类工具：执行体是一段存在服务端的代码，运行时在用户本机跑。
  // 这是模型自建工具的主形态——它把「反复要写的脚本」固化成带 schema 的函数。
  if (String(config.method ?? '').toLowerCase() === 'local_script') {
    return executeLocalScriptTool(call, tool)
  }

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

/**
 * 把调用参数注入脚本。
 *
 * 不用字符串替换（会被引号、换行、中文标点打断），统一走 base64：
 * 脚本开头多出一行反序列化，模型只要读 `__toolArgs` 就能拿到参数。
 */
function toolArgsPreamble(runtime: string, jsonArgs: string): string {
  const b64 = base64OfUtf8(jsonArgs)
  switch (runtime) {
    case 'python':
      return [
        'import json as __json, base64 as __b64',
        `__toolArgs = __json.loads(__b64.b64decode("${b64}").decode("utf-8"))`,
      ].join('\n')
    case 'powershell':
      return (
        '$__toolArgs = [System.Text.Encoding]::UTF8.GetString(' +
        `[Convert]::FromBase64String('${b64}')) | ConvertFrom-Json`
      )
    case 'php':
      return `$__toolArgs = json_decode(base64_decode('${b64}'), true);`
    default:
      return `const __toolArgs = JSON.parse(Buffer.from("${b64}", "base64").toString("utf8"));`
  }
}

function base64OfUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

async function executeLocalScriptTool(
  call: { tool_call_id: string; name: string; arguments: string },
  tool: RuntimeToolDefinition,
): Promise<ToolResultPayload> {
  const api = typeof window !== 'undefined' ? window.taskRunner : undefined
  if (!api) {
    return result(call, { ok: false, error: '脚本工具只能在桌面客户端执行' })
  }

  const config = tool.execution_config ?? {}
  const rawRuntime = String(config.runtime ?? 'node').toLowerCase()
  const runtime = ['node', 'python', 'powershell', 'php'].includes(rawRuntime)
    ? rawRuntime
    : 'node'
  const code = String(config.code ?? '')
  if (!code.trim()) {
    return result(call, {
      ok: false,
      error: `工具 ${tool.name} 没有可执行代码，需要重新创建`,
    })
  }

  let args: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(call.arguments || '{}') as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      args = parsed as Record<string, unknown>
    }
  } catch {
    return result(call, { ok: false, error: '工具参数不是合法 JSON' })
  }

  const timeout = Math.max(
    5,
    Math.min(300, Number(tool.execution_control?.timeout_seconds ?? 60)),
  )

  try {
    const outcome = await api.run({
      runtime,
      code: `${toolArgsPreamble(runtime, JSON.stringify(args))}\n${code}`,
      timeout,
    })
    return result(call, {
      ok: outcome.ok,
      exit_code: outcome.exit_code,
      stdout: outcome.stdout?.slice(0, 20000) ?? '',
      stderr: outcome.stderr?.slice(0, 4000) ?? '',
      ...(outcome.files?.length ? { files: outcome.files } : {}),
      ...(outcome.output_directory
        ? { output_directory: outcome.output_directory }
        : {}),
      ...(outcome.error ? { error: outcome.error } : {}),
      // 工具是模型自己写的，失败时它有能力修——把这条退路直接写进结果，
      // 免得它对着 stderr 反复猜。
      ...(outcome.ok
        ? {}
        : {
            hint: `如果失败原因是工具本身的代码问题，用 create_client_tool 以同名重新创建即可覆盖修复，不需要换方案绕开。`,
          }),
    })
  } catch (error) {
    return result(call, {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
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
