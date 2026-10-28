import { ipcMain } from 'electron'
import type {
  LocalVoiceEndpointConfig,
  LocalVoiceDiscoveredService,
  LocalVoiceMode,
  LocalVoiceSynthesizeRequest,
  LocalVoiceSynthesizeResponse,
} from '../../src/types/local-voice'

const MAX_AUDIO_BYTES = 25 * 1024 * 1024
const MAX_TEXT_LENGTH = 12_000
const REQUEST_TIMEOUT_MS = 90_000
const activeRequests = new Map<string, AbortController>()

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local')
  ) {
    return true
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) {
    return true
  }
  const match = /^172\.(\d{1,2})\./.exec(host)
  return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31)
}

function assertLocalVoiceUrl(url: URL): void {
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('本地语音地址只支持 http 或 https')
  }
  if (url.username || url.password) {
    throw new Error('本地语音地址中不要包含账号或密码')
  }
  if (!isPrivateOrLoopbackHost(url.hostname)) {
    throw new Error('语音地址必须是本机或局域网地址')
  }
}

function endpointForProtocol(config: LocalVoiceEndpointConfig): URL {
  const raw = config.endpoint.trim()
  if (!raw) throw new Error('请先填写本地语音服务地址')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('本地语音地址格式不正确，例如 http://127.0.0.1:9880')
  }
  assertLocalVoiceUrl(url)

  if (config.protocol === 'openai') {
    const pathname = url.pathname.replace(/\/+$/, '')
    if (pathname === '' || pathname === '/') {
      url.pathname = '/v1/audio/speech'
    } else if (pathname === '/v1') {
      url.pathname = '/v1/audio/speech'
    }
  } else if (config.protocol === 'gpt-sovits') {
    const pathname = url.pathname.replace(/\/+$/, '')
    if (pathname === '' || pathname === '/') {
      url.pathname = '/tts'
    }
  }
  return url
}

function requestBody(
  mode: LocalVoiceMode,
  text: string,
  config: LocalVoiceEndpointConfig,
): Record<string, unknown> {
  const format = config.format.trim() || 'wav'
  if (config.protocol === 'openai') {
    return {
      model: config.model.trim() || 'tts-1',
      input: text,
      voice: config.voice.trim() || 'alloy',
      response_format: format,
    }
  }
  if (config.protocol === 'gpt-sovits') {
    const refAudioPath = config.refAudioPath.trim()
    if (!refAudioPath) {
      throw new Error('GPT-SoVITS 需要参考音频路径；请填写本机已有的参考音频')
    }
    return {
      text,
      text_lang: 'zh',
      ref_audio_path: refAudioPath,
      prompt_text: config.promptText.trim(),
      prompt_lang: 'zh',
      text_split_method: 'cut5',
      batch_size: 1,
      media_type: format,
      streaming_mode: false,
    }
  }
  return {
    text,
    lyrics: text,
    voice: config.voice.trim(),
    model: config.model.trim(),
    mode,
    style: config.style.trim(),
    format,
  }
}

function base64ToBytes(value: string): Uint8Array | null {
  const raw = value.trim()
  if (!raw) return null
  const comma = raw.indexOf(',')
  const payload = raw.startsWith('data:') && comma >= 0
    ? raw.slice(comma + 1)
    : raw
  try {
    return new Uint8Array(Buffer.from(payload, 'base64'))
  } catch {
    return null
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function firstString(
  record: Record<string, unknown>,
  keys: string[],
): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function extractAudioReference(payload: unknown): {
  base64?: string
  url?: string
  mime?: string
} {
  const root = asRecord(payload)
  if (!root) return {}
  const nested = asRecord(root.data) ?? {}
  const rows = [root, nested]

  for (const row of rows) {
    const base64 = firstString(row, ['audio_base64', 'audioBase64', 'audio'])
    if (base64) return { base64, mime: firstString(row, ['mime', 'mime_type']) }
  }
  for (const row of rows) {
    const url = firstString(row, ['audio_url', 'audioUrl', 'url'])
    if (url) return { url, mime: firstString(row, ['mime', 'mime_type']) }
  }
  return {}
}

function mimeForFormat(format: string): string {
  const normalized = format.toLowerCase().replace(/^\./, '')
  if (normalized === 'mp3' || normalized === 'mpeg') return 'audio/mpeg'
  if (normalized === 'ogg' || normalized === 'opus') return 'audio/ogg'
  if (normalized === 'flac') return 'audio/flac'
  if (normalized === 'm4a' || normalized === 'aac') return 'audio/mp4'
  return 'audio/wav'
}

async function readAudioResponse(
  response: Response,
  endpoint: URL,
  config: LocalVoiceEndpointConfig,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<{ bytes: Uint8Array; mime: string; format: string }> {
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_AUDIO_BYTES) {
    throw new Error('本地语音返回的音频超过 25 MB')
  }
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
  if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > MAX_AUDIO_BYTES) {
      throw new Error('本地语音返回的音频超过 25 MB')
    }
    if (bytes.byteLength === 0) throw new Error('本地语音返回了空音频')
    const mime = contentType.split(';')[0] || mimeForFormat(config.format)
    return { bytes, mime, format: config.format.trim() || 'wav' }
  }

  const raw = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    throw new Error('本地语音返回格式无法识别，应返回音频流或包含音频地址的 JSON')
  }
  const reference = extractAudioReference(payload)
  if (reference.base64) {
    const bytes = base64ToBytes(reference.base64)
    if (!bytes?.byteLength) throw new Error('本地语音返回了无效的 Base64 音频')
    if (bytes.byteLength > MAX_AUDIO_BYTES) {
      throw new Error('本地语音返回的音频超过 25 MB')
    }
    return {
      bytes,
      mime: reference.mime || mimeForFormat(config.format),
      format: config.format.trim() || 'wav',
    }
  }
  if (!reference.url) {
    throw new Error('本地语音 JSON 中缺少 audio_base64 或 audio_url')
  }

  const audioUrl = new URL(reference.url, endpoint)
  assertLocalVoiceUrl(audioUrl)
  const audioResponse = await fetcher(audioUrl, {
    method: 'GET',
    signal,
    redirect: 'error',
  })
  if (!audioResponse.ok) {
    throw new Error(`读取本地语音音频失败（HTTP ${audioResponse.status}）`)
  }
  const length = Number(audioResponse.headers.get('content-length') ?? 0)
  if (length > MAX_AUDIO_BYTES) {
    throw new Error('本地语音返回的音频超过 25 MB')
  }
  const bytes = new Uint8Array(await audioResponse.arrayBuffer())
  if (!bytes.byteLength) throw new Error('本地语音返回了空音频')
  if (bytes.byteLength > MAX_AUDIO_BYTES) {
    throw new Error('本地语音返回的音频超过 25 MB')
  }
  return {
    bytes,
    mime:
      reference.mime ||
      (audioResponse.headers.get('content-type') ?? '').split(';')[0] ||
      mimeForFormat(config.format),
    format: config.format.trim() || 'wav',
  }
}

/**
 * 向用户配置的本机 TTS/歌声服务发起一次合成。
 * 导出后由单元测试注入 fetch，不依赖真实本地服务。
 */
export async function synthesizeLocalVoice(
  request: LocalVoiceSynthesizeRequest,
  fetcher: typeof fetch = fetch,
): Promise<LocalVoiceSynthesizeResponse> {
  const text = String(request.text ?? '').trim()
  if (!text) return { ok: false, error: '语音文本不能为空' }
  if (text.length > MAX_TEXT_LENGTH) {
    return { ok: false, error: `语音文本不能超过 ${MAX_TEXT_LENGTH} 字` }
  }

  const requestId = String(request.requestId ?? '').trim()
  if (!requestId) return { ok: false, error: '缺少语音请求 ID' }
  activeRequests.get(requestId)?.abort()
  const controller = new AbortController()
  activeRequests.set(requestId, controller)
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const endpoint = endpointForProtocol(request.config)
    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        Accept: 'audio/*, application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody(request.mode, text, request.config)),
      signal: controller.signal,
      redirect: 'error',
    })
    if (!response.ok) {
      const detail = (await response.text()).trim().slice(0, 1200)
      return {
        ok: false,
        error: detail
          ? `本地语音服务返回 HTTP ${response.status}：${detail}`
          : `本地语音服务返回 HTTP ${response.status}`,
      }
    }
    const audio = await readAudioResponse(
      response,
      endpoint,
      request.config,
      controller.signal,
      fetcher,
    )
    return {
      ok: true,
      data: {
        audio: audio.bytes,
        mime: audio.mime,
        format: audio.format,
      },
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, error: '本地语音请求已取消或超时' }
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  } finally {
    clearTimeout(timeout)
    if (activeRequests.get(requestId) === controller) {
      activeRequests.delete(requestId)
    }
  }
}

const DISCOVERY_TARGETS: Array<{
  endpoint: string
  protocol: LocalVoiceDiscoveredService['protocol']
}> = [
  { endpoint: 'http://127.0.0.1:9880', protocol: 'gpt-sovits' },
  { endpoint: 'http://127.0.0.1:5002', protocol: 'generic' },
  { endpoint: 'http://127.0.0.1:8880', protocol: 'openai' },
  { endpoint: 'http://127.0.0.1:8000', protocol: 'generic' },
  { endpoint: 'http://127.0.0.1:8080', protocol: 'generic' },
]

/**
 * 只探测常见本机语音端口，不做网段扫描。
 * 发现结果仍需用户或 Agent 明确选择后才能保存。
 */
export async function discoverLocalVoiceServices(
  fetcher: typeof fetch = fetch,
): Promise<LocalVoiceDiscoveredService[]> {
  const probes = DISCOVERY_TARGETS.flatMap((candidate) =>
    ['/health', '/docs', '/v1/models', '/'].map(async (probe) => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 1200)
      try {
        const response = await fetcher(`${candidate.endpoint}${probe}`, {
          method: 'GET',
          signal: controller.signal,
          redirect: 'manual',
        })
        if (!response.ok) return null
        return {
          endpoint: candidate.endpoint,
          protocol: candidate.protocol,
          probe,
        }
      } catch {
        return null
      } finally {
        clearTimeout(timeout)
      }
    }),
  )
  const rows = await Promise.all(probes)
  const byEndpoint = new Map<string, LocalVoiceDiscoveredService>()
  for (const row of rows) {
    if (row && !byEndpoint.has(row.endpoint)) byEndpoint.set(row.endpoint, row)
  }
  return [...byEndpoint.values()]
}

export function registerLocalVoiceHandlers(): void {
  ipcMain.handle(
    'local-voice:synthesize',
    async (_, request: LocalVoiceSynthesizeRequest) =>
      synthesizeLocalVoice(request),
  )
  ipcMain.handle('local-voice:cancel', (_, requestId: string) => {
    const controller = activeRequests.get(String(requestId))
    if (!controller) return { ok: false }
    controller.abort()
    activeRequests.delete(String(requestId))
    return { ok: true }
  })
  ipcMain.handle('local-voice:discover', async () => {
    try {
      return {
        ok: true,
        data: { services: await discoverLocalVoiceServices() },
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })
}
