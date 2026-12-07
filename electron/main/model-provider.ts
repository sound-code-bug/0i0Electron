import { ipcMain } from 'electron'

/** 探测用的超时：上游没响应时不要一直转圈 */
const PROBE_TIMEOUT_MS = 15000

type Protocol = 'chat' | 'responses' | 'anthropic' | 'gemini'

interface ProbeInput {
  baseUrl?: unknown
  apiKey?: unknown
  protocol?: unknown
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  return trimmed.replace(/\/+$/, '')
}

/** 各协议的模型列表地址：Anthropic 走 /v1，Gemini 走 /v1beta 且 Key 放 query */
function buildProbeUrl(baseUrl: string, protocol: Protocol, apiKey: string): string {
  const base = normalizeBaseUrl(baseUrl)

  if (protocol === 'anthropic') {
    return /\/v\d+$/.test(base) ? `${base}/models` : `${base}/v1/models`
  }

  if (protocol === 'gemini') {
    const prefix = /\/v1(beta)?\d*$/.test(base) ? base : `${base}/v1beta`
    const key = apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''
    return `${prefix}/models${key}`
  }

  return /\/v\d+$/.test(base) ? `${base}/models` : `${base}/v1/models`
}

function buildHeaders(protocol: Protocol, apiKey: string): Record<string, string> {
  if (!apiKey) return { Accept: 'application/json' }

  if (protocol === 'anthropic') {
    return {
      Accept: 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    }
  }
  if (protocol === 'gemini') {
    // Gemini 的 Key 在 query 上，不放鉴权头
    return { Accept: 'application/json' }
  }
  return { Accept: 'application/json', Authorization: `Bearer ${apiKey}` }
}

/** 从响应体里挑出模型名：OpenAI 系看 data[].id，Gemini 看 models[].name */
function extractModels(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const body = payload as Record<string, unknown>

  const list = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : Array.isArray(body.result)
        ? body.result
        : []

  const names: string[] = []
  for (const item of list) {
    if (typeof item === 'string') {
      names.push(item)
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const name = record.id ?? record.name ?? record.model
    if (typeof name === 'string' && name.trim()) {
      names.push(name.replace(/^models\//, '').trim())
    }
  }

  return Array.from(new Set(names)).slice(0, 300)
}

function messageForStatus(status: number, hasKey: boolean): string {
  if (status >= 200 && status < 300) return '连接正常'
  if (status === 401 || status === 403) {
    return hasKey ? 'Key 无效或没有该模型的权限' : '地址可达，但需要填 API Key'
  }
  if (status === 404) return '地址不对：这个路径没有接口，检查一下地址末尾'
  if (status === 429) return '被上游限流了，稍后再试'
  if (status >= 500) return `上游服务出错（HTTP ${status}）`
  return `请求被拒绝（HTTP ${status}）`
}

async function probe(input: ProbeInput) {
  const rawBaseUrl = typeof input.baseUrl === 'string' ? input.baseUrl : ''
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  const protocol: Protocol =
    input.protocol === 'anthropic' || input.protocol === 'gemini' || input.protocol === 'responses'
      ? input.protocol
      : 'chat'

  const url = buildProbeUrl(rawBaseUrl, protocol, apiKey)
  if (!url) {
    return { ok: false, status: 0, models: [] as string[], message: '先填地址', url: '' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: buildHeaders(protocol, apiKey),
      signal: controller.signal,
    })

    const text = await response.text()
    let payload: unknown = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = null
    }

    const models = extractModels(payload)
    const ok = response.ok
    const baseMessage = messageForStatus(response.status, apiKey !== '')
    const message =
      ok && models.length === 0
        ? '连接正常，但这个供应商没有返回模型列表，手动填模型名即可'
        : baseMessage

    return {
      ok,
      status: response.status,
      models,
      message,
      url,
    }
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    return {
      ok: false,
      status: 0,
      models: [] as string[],
      message: aborted
        ? `连接超时（${PROBE_TIMEOUT_MS / 1000} 秒）：地址不通或被网络挡住`
        : `连不上：${error instanceof Error ? error.message : String(error)}`,
      url,
    }
  } finally {
    clearTimeout(timer)
  }
}

export function registerModelProviderHandlers(): void {
  ipcMain.handle('model-provider:probe', async (_event, input: ProbeInput) => probe(input ?? {}))
}
