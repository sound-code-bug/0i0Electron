import { afterEach, describe, expect, it, vi } from 'vitest'

import { executeVoiceTool, VOICE_TOOLS } from './voice-tools'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('voice tool', () => {
  it('exposes a speak_text function with bounded text', () => {
    expect(VOICE_TOOLS).toHaveLength(1)
    expect(VOICE_TOOLS[0].function).toMatchObject({
      name: 'speak_text',
      parameters: {
        type: 'object',
        required: ['text'],
      },
    })
  })

  it('plays server audio and never asks the model to create an MP3 file', async () => {
    const listeners = new Map<string, () => void>()
    class FakeAudio {
      play = vi.fn(async () => {
        setTimeout(() => listeners.get('ended')?.(), 0)
      })
      pause = vi.fn()
      addEventListener = vi.fn((event: string, listener: () => void) => {
        listeners.set(event, listener)
      })
      removeEventListener = vi.fn((event: string) => {
        listeners.delete(event)
      })
    }
    vi.stubGlobal('window', {
      location: { protocol: 'http:' },
    })
    vi.stubGlobal('Audio', FakeAudio)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      new Uint8Array([1, 2, 3]),
      {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-TTS-Voice': 'coral',
        },
      },
    )))

    const result = await executeVoiceTool({
      tool_call_id: 'call-voice',
      name: 'speak_text',
      arguments: JSON.stringify({
        text: '我现在有嗓子了。',
        style: '温柔',
        speed: 1.1,
      }),
    })

    expect(JSON.parse(result.content)).toMatchObject({
      ok: true,
      spoken: true,
      voice: 'coral',
    })
    const request = vi.mocked(fetch).mock.calls[0]
    expect(String(request[0])).toContain('/client/voice/synthesize')
    expect(JSON.parse(String((request[1] as RequestInit).body))).toEqual({
      text: '我现在有嗓子了。',
      style: '温柔',
      speed: 1.1,
    })
  })
})
