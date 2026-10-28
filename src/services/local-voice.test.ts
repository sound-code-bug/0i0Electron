import { describe, expect, it } from 'vitest'
import {
  cleanTextForVoice,
  DEFAULT_LOCAL_VOICE_CONFIG,
  effectiveLocalVoiceConfig,
  isSingingRequest,
  normalizeLocalVoiceConfig,
} from './local-voice'

describe('local voice client helpers', () => {
  it('normalizes partial configuration with nested defaults', () => {
    const config = normalizeLocalVoiceConfig({
      enabled: true,
      autoSpeak: true,
      speech: { endpoint: 'http://127.0.0.1:9880' },
    })

    expect(config.enabled).toBe(true)
    expect(config.autoSpeak).toBe(true)
    expect(config.speech.endpoint).toBe('http://127.0.0.1:9880')
    expect(config.speech.protocol).toBe(
      DEFAULT_LOCAL_VOICE_CONFIG.speech.protocol,
    )
    expect(config.singing.protocol).toBe('generic')
    expect(config.agentProfiles).toEqual({})
  })

  it('restores an agent-specific override from local storage shape', () => {
    const config = normalizeLocalVoiceConfig({
      enabled: false,
      agentProfiles: {
        '672': {
          enabled: true,
          autoSpeak: true,
          speech: {
            endpoint: 'http://127.0.0.1:9880',
            voice: 'fish-voice',
          },
        },
      },
    })

    expect(config.agentProfiles['672']).toMatchObject({
      enabled: true,
      autoSpeak: true,
      speech: {
        endpoint: 'http://127.0.0.1:9880',
        voice: 'fish-voice',
      },
    })
    expect(effectiveLocalVoiceConfig(672, config).speech.endpoint).toBe(
      'http://127.0.0.1:9880',
    )
    expect(effectiveLocalVoiceConfig(673, config).enabled).toBe(false)
  })

  it('removes markdown wrappers before sending text to TTS', () => {
    expect(
      cleanTextForVoice('**你好**\n\n[打开网页](https://example.com)\n`代码`'),
    ).toBe('你好\n\n打开网页\n代码')
  })

  it('detects explicit singing requests without treating ordinary chat as songs', () => {
    expect(isSingingRequest('给我唱首歌吧')).toBe(true)
    expect(isSingingRequest('来首歌听听')).toBe(true)
    expect(isSingingRequest('唱歌怎么配置')).toBe(false)
    expect(isSingingRequest('今天心情不错')).toBe(false)
  })
})
