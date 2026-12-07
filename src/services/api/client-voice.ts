import { clientFetch } from '@/services/api'
import { resolveApiBaseURL } from '@/utils/request'
import { get } from '@/utils/request'

export interface VoiceOptionGroup {
  id: number
  name: string
  model_identifier: string
  provider: string
  is_default: boolean
  voices: string[]
}

interface LegacyResult<T> {
  status: number
  info: string
  data: T
}

export function getClientVoiceOptions() {
  return get<LegacyResult<VoiceOptionGroup[]>>('/client/voice/options')
}

export async function previewClientVoice(input: {
  modelId: number
  voice: string
  speed?: number
  text?: string
}): Promise<string> {
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/voice/preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_id: input.modelId,
        voice: input.voice,
        speed: input.speed ?? 1,
        text: input.text ?? '你好，这是当前音色的试听效果。',
      }),
    },
  )
  const contentType = response.headers.get('content-type') || ''
  if (!response.ok || !contentType.startsWith('audio/')) {
    const payload = (await response.json().catch(() => null)) as {
      info?: string
    } | null
    throw new Error(payload?.info || '音色试听失败')
  }

  return URL.createObjectURL(await response.blob())
}
