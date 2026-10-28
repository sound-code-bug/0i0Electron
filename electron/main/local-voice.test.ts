import { describe, expect, it, vi } from 'vitest'
import {
  discoverLocalVoiceServices,
  synthesizeLocalVoice,
} from './local-voice'
import type {
  LocalVoiceEndpointConfig,
  LocalVoiceMode,
} from '../../src/types/local-voice'

function config(
  patch: Partial<LocalVoiceEndpointConfig> = {},
): LocalVoiceEndpointConfig {
  return {
    endpoint: 'http://127.0.0.1:9880',
    protocol: 'openai',
    voice: 'alloy',
    model: 'tts-1',
    refAudioPath: '',
    promptText: '',
    style: '',
    format: 'wav',
    ...patch,
  }
}

function request(
  mode: LocalVoiceMode = 'speech',
  endpoint = config(),
) {
  return {
    requestId: `test-${Math.random()}`,
    mode,
    text: '你好，今天过得怎么样？',
    config: endpoint,
  }
}

describe('local voice synthesis', () => {
  it('calls an OpenAI-compatible local endpoint and returns audio bytes', async () => {
    const fetcher = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body).toMatchObject({
        model: 'tts-1',
        input: '你好，今天过得怎么样？',
        voice: 'alloy',
        response_format: 'wav',
      })
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'audio/wav' },
      })
    })

    const result = await synthesizeLocalVoice(
      request(),
      fetcher as typeof fetch,
    )

    expect(fetcher).toHaveBeenCalledOnce()
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'http://127.0.0.1:9880/v1/audio/speech',
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.mime).toBe('audio/wav')
      expect(Array.from(result.data.audio)).toEqual([1, 2, 3])
    }
  })

  it('sends lyrics and singing mode to a generic local singing service', async () => {
    const fetcher = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body).toMatchObject({
        lyrics: '你好，今天过得怎么样？',
        mode: 'singing',
        voice: 'singer-a',
        style: 'pop',
      })
      return new Response(
        JSON.stringify({ data: { audio_base64: 'AQID' } }),
        { headers: { 'content-type': 'application/json' } },
      )
    })

    const result = await synthesizeLocalVoice(
      request(
        'singing',
        config({
          endpoint: 'http://localhost:9000/sing',
          protocol: 'generic',
          voice: 'singer-a',
          style: 'pop',
        }),
      ),
      fetcher as typeof fetch,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(Array.from(result.data.audio)).toEqual([1, 2, 3])
    }
  })

  it('rejects non-local endpoints before making a request', async () => {
    const fetcher = vi.fn()
    const result = await synthesizeLocalVoice(
      request('speech', config({ endpoint: 'https://example.com' })),
      fetcher as typeof fetch,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('本机或局域网')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('requires a reference audio path for GPT-SoVITS', async () => {
    const fetcher = vi.fn()
    const result = await synthesizeLocalVoice(
      request('speech', config({ protocol: 'gpt-sovits' })),
      fetcher as typeof fetch,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('参考音频路径')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('discovers known local TTS ports without scanning the network', async () => {
    const fetcher = vi.fn(async (url: URL | RequestInfo) => {
      if (String(url) === 'http://127.0.0.1:9880/docs') {
        return new Response('ok', { status: 200 })
      }
      return new Response('', { status: 404 })
    })

    const services = await discoverLocalVoiceServices(
      fetcher as typeof fetch,
    )

    expect(services).toEqual([
      {
        endpoint: 'http://127.0.0.1:9880',
        protocol: 'gpt-sovits',
        probe: '/docs',
      },
    ])
  })
})
