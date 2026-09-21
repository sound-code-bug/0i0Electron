import { describe, expect, it } from 'vitest'

import { parseCurrentMediaOutput } from './desktop-media'

describe('desktop media output', () => {
  it('parses current media information from PowerShell output', () => {
    expect(
      parseCurrentMediaOutput(
        '\uFEFF{"available":true,"title":"晴天","artist":"周杰伦","album":"叶惠美","status":"Playing","source":"QQMusic.exe"}',
      ),
    ).toEqual({
      available: true,
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      status: 'Playing',
      source: 'QQMusic.exe',
      error: undefined,
      message: undefined,
      diagnostic: undefined,
      audioSessions: undefined,
    })
  })

  it('keeps an unavailable result when no media session exists', () => {
    expect(parseCurrentMediaOutput('{"available":false}')).toEqual({
      available: false,
      title: undefined,
      artist: undefined,
      album: undefined,
      status: undefined,
      source: undefined,
      error: undefined,
      message: undefined,
      diagnostic: undefined,
      audioSessions: undefined,
    })
  })

  it('ignores unrelated output before the JSON result', () => {
    expect(parseCurrentMediaOutput('warning\n{"available":false,"error":"媒体服务不可用"}\n')).toEqual({
      available: false,
      title: undefined,
      artist: undefined,
      album: undefined,
      status: undefined,
      source: undefined,
      error: '媒体服务不可用',
      message: undefined,
      diagnostic: undefined,
      audioSessions: undefined,
    })
  })

  it('parses audio-session fallback when system media metadata is unavailable', () => {
    expect(
      parseCurrentMediaOutput(
        '{"available":false,"message_key":"no_active_audio","diagnostic_code":"system_media_unavailable","audio_sessions":[{"source":"cloudmusic.exe","status":"Inactive","active":false,"process_id":43360}]}',
      ),
    ).toEqual({
      available: false,
      title: undefined,
      artist: undefined,
      album: undefined,
      status: undefined,
      source: undefined,
      error: undefined,
      message: '未检测到正在播放的音频；相关应用可能处于暂停或空闲状态。',
      diagnostic: '系统媒体信息接口不可用',
      audioSessions: [{
        source: 'cloudmusic.exe',
        status: 'Inactive',
        active: false,
        processId: 43360,
      }],
    })
  })
})
