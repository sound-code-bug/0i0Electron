import { clientFetch } from '@/services/api'
import { resolveApiBaseURL } from '@/utils/request'
import { del, get, post, upload } from '@/utils/request'

export interface VoiceCloneModelOption {
  id: number
  model_identifier: string
  display_name: string
  provider: string
  default_voice: string
}

export interface VoiceProfile {
  id: number
  name: string
  provider: string
  model_id: number
  model_identifier: string
  status: number
  status_text: string
  language_code: string
  demo_audio_url: string
  is_default: boolean
  provider_message: string
  sample_name: string
  created_at: string | null
  last_checked_at: string | null
}

interface LegacyResult<T> {
  status: number
  info: string
  data: T
}

export function listVoiceProfiles() {
  return get<LegacyResult<VoiceProfile[]>>('/client/voice-profiles')
}

export function listVoiceCloneModels() {
  return get<LegacyResult<VoiceCloneModelOption[]>>(
    '/client/voice-profiles/options',
  )
}

export function createVoiceProfile(input: {
  file: File
  name: string
  modelId: number
  languageCode?: string
  consent: boolean
}) {
  return upload<LegacyResult<VoiceProfile>>(
    '/client/voice-profiles',
    input.file,
    {
      fieldName: 'file',
      formData: {
        name: input.name,
        model_id: String(input.modelId),
        language_code: input.languageCode || 'zh-CN',
        consent: input.consent ? '1' : '0',
      },
    },
  )
}

export function refreshVoiceProfile(id: number) {
  return post<LegacyResult<VoiceProfile>>(
    `/client/voice-profiles/${id}/refresh`,
  )
}

export function setDefaultVoiceProfile(id: number) {
  return post<LegacyResult<VoiceProfile>>(
    `/client/voice-profiles/${id}/default`,
  )
}

export function deleteVoiceProfile(id: number) {
  return del<LegacyResult<boolean>>(`/client/voice-profiles/${id}`)
}

export async function previewVoiceProfile(id: number): Promise<string> {
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/voice-profiles/${id}/preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: '你好，我是你的专属语音助手，很高兴和你聊天。',
      }),
    },
  )

  const type = response.headers.get('content-type') || ''
  if (!response.ok || !type.startsWith('audio/')) {
    const payload = (await response.json().catch(() => null)) as {
      info?: string
    } | null
    throw new Error(payload?.info || '试听失败')
  }
  return URL.createObjectURL(await response.blob())
}
