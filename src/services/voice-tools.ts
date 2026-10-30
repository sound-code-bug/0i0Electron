import type { ToolResultPayload } from '@/services/api/client-chat'
import { clientFetch } from '@/services/api'
import { resolveApiBaseURL } from '@/utils/request'

export const VOICE_TOOL_NAMES = new Set(['speak_text'])

export const VOICE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'speak_text',
      description:
        '把一段文字用角色声音朗读给用户。只有用户要求你“说话”“读出来”“用语音回答”或想听你的声音时调用。不要通过 terminal_exec 或桌面文件自行生成音频，也不要创建 MP3；本工具直接通过后台配置的 TTS 服务播放。',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: '要朗读的纯文本，最多 600 字。不要包含 Markdown、URL 或舞台说明。',
          },
          voice: {
            type: 'string',
            description: '可选音色名。省略时使用后台 TTS 模型配置的默认音色。',
          },
          style: {
            type: 'string',
            description: '可选情绪和语气，例如“温柔、自然、有点撒娇”。',
          },
          speed: {
            type: 'number',
            description: '语速，0.5 到 2.0，默认 1.0。',
          },
        },
        required: ['text'],
      },
    },
  },
] as const

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export function isVoiceAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof globalThis.Audio === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  )
}

export function getVoiceToolDefs(): unknown[] {
  return isVoiceAvailable() ? (VOICE_TOOLS as unknown as unknown[]) : []
}

async function playAudio(blob: Blob, signal?: AbortSignal): Promise<void> {
  const url = URL.createObjectURL(blob)
  const audio = new Audio(url)
  try {
    if (signal?.aborted) throw new DOMException('朗读已取消', 'AbortError')
    await audio.play()
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        signal?.removeEventListener('abort', abort)
        audio.removeEventListener('ended', ended)
        audio.removeEventListener('error', failed)
      }
      const ended = () => {
        cleanup()
        resolve()
      }
      const failed = () => {
        cleanup()
        reject(new Error('音频播放失败'))
      }
      const abort = () => {
        cleanup()
        audio.pause()
        reject(new DOMException('朗读已取消', 'AbortError'))
      }
      audio.addEventListener('ended', ended, { once: true })
      audio.addEventListener('error', failed, { once: true })
      signal?.addEventListener('abort', abort, { once: true })
    })
  } finally {
    audio.pause()
    URL.revokeObjectURL(url)
  }
}

export async function executeVoiceTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  signal?: AbortSignal,
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  const text = String(args.text ?? '').trim()
  if (!text) {
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({ ok: false, error: '朗读文本不能为空' }),
    }
  }

  try {
    const response = await clientFetch(
      `${resolveApiBaseURL()}/client/voice/synthesize`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, 600),
          ...(args.voice ? { voice: String(args.voice) } : {}),
          ...(args.style ? { style: String(args.style) } : {}),
          ...(typeof args.speed === 'number' ? { speed: args.speed } : {}),
        }),
        signal,
      },
    )

    const contentType = response.headers.get('content-type') ?? ''
    if (!response.ok || !contentType.startsWith('audio/')) {
      const payload = (await response.json().catch(() => null)) as {
        info?: string
        message?: string
      } | null
      throw new Error(
        payload?.info || payload?.message || '语音合成失败',
      )
    }

    await playAudio(await response.blob(), signal)
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: true,
        spoken: true,
        characters: Array.from(text).length,
        voice: response.headers.get('x-tts-voice') || String(args.voice || ''),
      }),
    }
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
