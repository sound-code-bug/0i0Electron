export interface CurrentMediaResult {
  available: boolean
  title?: string
  artist?: string
  album?: string
  status?: string
  source?: string
  error?: string
  message?: string
  diagnostic?: string
  audioSessions?: CurrentAudioSession[]
}

export interface CurrentAudioSession {
  source?: string
  status?: string
  active: boolean
  processId?: number
}

function readText(value: unknown): string | undefined {
  const text = String(value ?? '').trim()
  return text || undefined
}

function readNumber(value: unknown): number | undefined {
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function readAudioSessions(value: unknown): CurrentAudioSession[] | undefined {
  if (!Array.isArray(value)) return undefined

  const sessions = value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const session = item as Record<string, unknown>
    return [{
      source: readText(session.source),
      status: readText(session.status),
      active: session.active === true,
      processId: readNumber(session.process_id),
    }]
  })

  return sessions.length ? sessions : undefined
}

function readMediaMessage(code: unknown): string | undefined {
  switch (readText(code)) {
    case 'active_audio_without_metadata':
      return '检测到正在播放的音频，但系统媒体信息接口不可用，无法读取歌曲标题。'
    case 'current_media_without_title':
      return '检测到正在播放的音频，但当前媒体没有提供歌曲标题。'
    case 'no_active_audio':
      return '未检测到正在播放的音频；相关应用可能处于暂停或空闲状态。'
    case 'no_media_session':
      return '未检测到系统媒体会话或正在播放的音频。'
    default:
      return undefined
  }
}

function readMediaDiagnostic(code: unknown): string | undefined {
  return readText(code) === 'system_media_unavailable'
    ? '系统媒体信息接口不可用'
    : undefined
}

/** 解析主进程 PowerShell 媒体会话脚本的单行 JSON 输出。 */
export function parseCurrentMediaOutput(output: string): CurrentMediaResult | null {
  const lines = output.replace(/^\uFEFF/, '').trim().split(/\r?\n/)

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]?.trim()
    if (!line?.startsWith('{') || !line.endsWith('}')) continue

    try {
      const value = JSON.parse(line) as Record<string, unknown>
      if (typeof value.available !== 'boolean') continue

      return {
        available: value.available,
        title: readText(value.title),
        artist: readText(value.artist),
        album: readText(value.album),
        status: readText(value.status),
        source: readText(value.source),
        error: readText(value.error),
        message: readText(value.message) ?? readMediaMessage(value.message_key),
        diagnostic:
          readText(value.diagnostic) ??
          readMediaDiagnostic(value.diagnostic_code),
        audioSessions: readAudioSessions(value.audio_sessions),
      }
    } catch {
      continue
    }
  }

  return null
}
