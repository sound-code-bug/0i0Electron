import type { ToolResultPayload } from '@/services/api/client-chat'
import { clientFetch } from '@/services/api'
import {
  buildVoiceCacheKey,
  synthesizeSpeechWithMeta,
  type VoiceBarRecord,
} from '@/services/voice-speech'
import { resolveApiBaseURL } from '@/utils/request'

export const VOICE_TOOL_NAMES = new Set(['speak_text', 'adjust_voice'])

export const VOICE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'speak_text',
      description:
        '把一段文字用角色声音朗读给用户。只有用户要求你“说话”“读出来”“用语音回答”或想听你的声音时调用。不要通过 terminal_exec 或桌面文件自行生成音频，也不要创建 MP3；本工具直接通过后台配置的 TTS 服务播放。'
        + '感情要求（每次必带，由你按当下情境和角色人设决定，不要平读、不要播报腔）：必须传 emotion（情绪）和 intensity（强度），expression 表情必须与 emotion 一致；'
        + 'text 本身也要带感情演绎地写——自然的语气词、停顿和标点，像真人对亲近的人说话。少女/亲昵人设默认更嗲一点、更亲昵一点（如撒娇、温柔、开心），除非当下情境或人设明确不适合。',
      parameters: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: '要朗读的纯文本，最多 600 字。不要包含 Markdown、URL 或舞台说明。要带感情演绎地写：语气词、停顿、标点都要服务于 emotion，不要写成平铺直叙的播报稿。',
          },
          voice: {
            type: 'string',
            description: '可选音色名：用户不喜欢当前音色时，可指定换成音色库里的另一个音色。音色性别必须与当前角色性别一致（女角色只能用女声，男角色只能用男声），不一致时后端会忽略。省略时使用当前角色的音色（默认音色或已保存的专属音色）。',
          },
          emotion: {
            type: 'string',
            description: '必填：这条语音的情绪，由你按当下情境决定。参考：开心、撒娇、委屈、温柔、兴奋、平静、害羞、得意、难过；也可以用自由短词（如“小得意”“软乎乎”），2-6 字。不要缺省、不要永远平静。',
          },
          intensity: {
            type: 'number',
            description: '必填：情绪强度 0 到 1。0.3 左右是淡淡的，0.6 左右明显带感情，0.85 以上是浓烈外放。按当下情境给，不要每次都填同一个数。',
          },
          style: {
            type: 'string',
            description: '可选演绎指令，与 emotion 配合，例如“嗲一点、尾音上扬、像凑近耳边说”“委屈巴巴、带点鼻音”。',
          },
          speed: {
            type: 'number',
            description: '语速，0.5 到 2.0，默认 1.0。',
          },
          pitch: {
            type: 'number',
            description: '音调档位，-12 到 12，0 为原调。正数更高更清亮（年轻女声可试 +2 到 +4），负数更低沉。省略时用已保存的音调。',
          },
          expression: {
            type: 'string',
            description: '这条语音旁显示的表情，必须与 emotion 一致，由你决定，一个 emoji 或简短表情词，如撒娇配 🥺、开心配 😊、委屈配 🥹。',
          },
        },
        required: ['text', 'emotion', 'intensity'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'adjust_voice',
      description:
        '调整你自己的声音。每个角色有默认音色；音色性别必须跟随当前角色的性别：女角色只能换成女声，男角色只能换成男声，与角色性别不符的要求会被忽略或拒绝。可以在 request 里写“22岁左右的女生，青春清亮”这类描述，也可以用 voice 直接指定音色库里的音色，用 pitch 调音调。用户对当前音色不满意、或想要某种感觉时调用，例如“声音年轻一点”“嗲一点”“语速慢点”“俏皮一点”“换个声音”“恢复默认音色”。系统会在角色默认音色（或已保存的专属音色）基础上调整音色/语速/风格，播放一段试听，并保存为该用户对该角色的专属音色，后续语音消息与语音通话都用它。用户说满意/就这个时不用再调用；不满意就按新要求再调用一次。用户提出调整时必须调用本工具，不得以角色人设拒绝或只口头答应；调用完成后再以角色口吻问用户满意吗。计费：真调音色设计成功扣 300 积分（失败不扣）；只改语速/情绪等参数不扣；余额不足会拒绝且不调上游，不要原样重试，先告诉用户充值。调用后把工具结果里的扣费情况如实告诉用户。'
        + '感情要求（试听也算发语音，每次必带，由你决定）：必须传 emotion 和 intensity，expression 必须与 emotion 一致；preview_text 要带感情演绎地写、带语气词和停顿，不要平读默认句。少女/亲昵人设试听默认嗲一点、亲昵一点，让用户一听就感受到感情。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['adjust', 'reset'],
            description: 'adjust=按描述调整；reset=恢复角色默认音色。默认 adjust。',
          },
          descriptors: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'younger',
                'sweeter',
                'playful',
                'gentler',
                'mature',
                'calmer',
                'energetic',
                'slower',
                'faster',
                'female',
                'male',
              ],
            },
            description:
              '想要的感觉，可多选：younger 更年轻、sweeter 更嗲/甜、playful 更俏皮、gentler 更温柔、mature 更成熟、calmer 更沉稳、energetic 更有活力、slower 语速慢、faster 语速快、female 女声、male 男声。',
          },
          request: {
            type: 'string',
            description: '用户原话或补充描述，例如“像22岁左右，青春活力，带点俏皮”。',
          },
          speed: {
            type: 'number',
            description: '可选目标语速 0.5 到 1.5；不填则按 descriptors 微调。',
          },
          voice: {
            type: 'string',
            description: '可选：直接换成音色库里的某个音色 id 或名称。必须与当前角色性别一致，指定后不会再花钱设计新音色。',
          },
          pitch: {
            type: 'number',
            description: '可选音调档位，-12 到 12，0 为原调。正数更高更清亮，负数更低沉。只改音调不扣音色设计积分。',
          },
          style: {
            type: 'string',
            description: '可选风格指令，与 emotion 配合，例如“甜美、带点撒娇，语气自然”“嗲一点、尾音软软的”。',
          },
          emotion: {
            type: 'string',
            description: '必填：试听这句的情绪，由你按当下情境决定。参考：开心、撒娇、委屈、温柔、兴奋、平静、害羞、得意；也可以用自由短词，2-6 字。',
          },
          intensity: {
            type: 'number',
            description: '必填：情绪强度 0 到 1。0.3 淡淡的，0.6 明显带感情，0.85 以上浓烈外放。',
          },
          preview_text: {
            type: 'string',
            description: '试听要说的话，最多 120 字。要带感情演绎地写（语气词、停顿、亲昵称呼），不要平读、不要只念“这是我的声音”；省略时才用默认试听句。',
          },
          expression: {
            type: 'string',
            description: '试听语音条旁显示的表情，必须与 emotion 一致，由你决定，一个 emoji 或简短表情词，如撒娇配 🥺、开心配 😊。',
          },
        },
        required: ['emotion', 'intensity'],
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

/**
 * 情绪参数的执行层清洗：情绪本身由大模型决定，这里只做透传前的
 * 长度/范围约束，不判断、不改写、不兜底出一个情绪来。
 */
function emotionOf(args: Record<string, unknown>): string {
  return String(args.emotion ?? '').trim().slice(0, 16)
}

function intensityOf(args: Record<string, unknown>): number | undefined {
  if (args.intensity === undefined || args.intensity === null || args.intensity === '') {
    return undefined
  }
  const value = Number(args.intensity)
  if (!Number.isFinite(value)) return undefined
  return Math.min(1, Math.max(0, value))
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

async function playAudioUrl(
  url: string,
  signal?: AbortSignal,
  revokeAfter = false,
): Promise<number> {
  const audio = new Audio(url)
  let duration = 0
  audio.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audio.duration)) duration = audio.duration
  })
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
    return duration
  } finally {
    audio.pause()
    // 有 audio_url 或已进会话缓存的 blob 不能回收，语音条重播还要用它。
    if (revokeAfter && url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

/** voice_bar 扩展字段：重播靠它播缓存音频，不按当前音色重新合成。 */
function voiceBarFields(record: VoiceBarRecord, duration: number) {
  return {
    audio_url: record.audio_url,
    audio_path: record.audio_path,
    duration_seconds:
      duration > 0
        ? Math.ceil(duration)
        : record.duration_seconds
          ? Math.ceil(record.duration_seconds)
          : undefined,
    text: record.text,
    emotion: record.emotion,
    intensity: record.intensity,
    voice_profile_version: record.voice_profile_version,
    cache_key: record.cache_key,
    cache_hit: record.cache_hit,
  }
}

export async function executeVoiceTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  signal?: AbortSignal,
  agentId?: number,
): Promise<ToolResultPayload> {
  const args = parseArgs(call.arguments)
  if (call.name === 'adjust_voice') {
    return executeAdjustVoiceTool(call, args, signal, agentId)
  }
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
    const spokenText = text.slice(0, 600)
    // 新合成尚不知道当前音色档案版本：cache_key 版本段为 current，
    // 后端解析实际版本后规范化并回传 cache_key/voice_profile_version/
    // audio_url，前端原样落进 voice_bar；重播带旧 cache_key+版本，
    // 后端命中返回同一文件，音色变更不影响旧条。
    const result = await synthesizeSpeechWithMeta(
      spokenText,
      {
        voice: args.voice ? String(args.voice) : undefined,
        // 感情透传：emotion/intensity 由模型决定，原样交给后端语音接口演绎。
        emotion: emotionOf(args) || undefined,
        intensity: intensityOf(args),
        style: args.style ? String(args.style) : undefined,
        speed: typeof args.speed === 'number' ? args.speed : undefined,
        pitch: typeof args.pitch === 'number' ? args.pitch : undefined,
        agentId,
        cacheKey: buildVoiceCacheKey({
          agentId,
          text: spokenText,
          emotion: emotionOf(args) || undefined,
          intensity: intensityOf(args),
        }),
        remember: true,
      },
      signal,
    )
    const duration = await playAudioUrl(
      result.url,
      signal,
      Boolean(result.record.audio_url),
    )
    return {
      tool_call_id: call.tool_call_id,
      name: call.name,
      arguments: call.arguments || '{}',
      content: JSON.stringify({
        ok: true,
        spoken: true,
        emotion: emotionOf(args) || undefined,
        intensity: intensityOf(args),
        // 语音条渲染+缓存数据：随工具结果落库，刷新后从历史工具记录还原，
        // 重播优先播 audio_url，不调合成接口。
        voice_bar: {
          kind: 'voice',
          ...voiceBarFields(result.record, duration),
          expression: String(args.expression ?? '').trim() || undefined,
        },
        characters: Array.from(text).length,
        voice: result.voice || String(args.voice || ''),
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

/**
 * 播放音色试听：只带 agent_id 走 synthesize，后端优先用刚保存的
 * 专属音色，听到的就是后续语音消息/通话的实际效果。
 * adjust_voice 工具调音后用它播放试听。
 */
export async function playVoicePreview(
  agentId: number,
  previewText: string,
  signal?: AbortSignal,
  feeling?: {
    emotion?: string
    intensity?: number
    style?: string
    voiceProfileVersion?: string
  },
): Promise<{ text: string; duration: number; record: VoiceBarRecord }> {
  const text = previewText.trim().slice(0, 120) ||
    '你好呀，这是我调整之后的声音，你听听喜不喜欢。'
  const result = await synthesizeSpeechWithMeta(
    text,
    {
      agentId,
      // 试听同样带感情：emotion/intensity/style 由模型决定，透传给后端演绎。
      emotion: feeling?.emotion,
      intensity: feeling?.intensity,
      style: feeling?.style,
      voiceProfileVersion: feeling?.voiceProfileVersion,
      cacheKey: buildVoiceCacheKey({
        agentId,
        text,
        emotion: feeling?.emotion,
        intensity: feeling?.intensity,
        voiceProfileVersion: feeling?.voiceProfileVersion,
      }),
      remember: true,
    },
    signal,
  )
  const duration = await playAudioUrl(
    result.url,
    signal,
    Boolean(result.record.audio_url),
  )
  return { text, duration, record: result.record }
}

/**
 * 对话调音色：后端按描述在角色默认音色基础上调整并保存为用户-角色
 * 专属音色，这里拿到结果后立刻用新音色合成试听并播放。
 * 试听走 /client/voice/synthesize 且只带 agent_id，后端会优先用刚保存
 * 的专属音色，这样听到的就是后续语音消息/通话的实际效果。
 */
async function executeAdjustVoiceTool(
  call: { tool_call_id: string; name: string; arguments: string },
  args: Record<string, unknown>,
  signal?: AbortSignal,
  agentId?: number,
): Promise<ToolResultPayload> {
  const wrap = (content: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(content),
  })
  if (!agentId) {
    return wrap({ ok: false, error: '当前对话没有绑定角色，无法调整音色' })
  }
  const action = args.action === 'reset' ? 'reset' : 'adjust'
  try {
    const response = await clientFetch(
      `${resolveApiBaseURL()}/client/voice/preference/${action}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent_id: agentId,
          // 工具调用 id 作幂等键：同请求重试不重复设计/扣费。
          idempotency_key: call.tool_call_id,
          descriptors: Array.isArray(args.descriptors)
            ? args.descriptors.map(String)
            : [],
          ...(args.request ? { request: String(args.request) } : {}),
          ...(typeof args.speed === 'number' ? { speed: args.speed } : {}),
          ...(args.voice ? { voice: String(args.voice) } : {}),
          ...(typeof args.pitch === 'number' ? { pitch: Math.round(args.pitch) } : {}),
          ...(args.style ? { style: String(args.style) } : {}),
          ...(emotionOf(args) ? { emotion: emotionOf(args) } : {}),
          ...(intensityOf(args) !== undefined
            ? { intensity: intensityOf(args) }
            : {}),
        }),
        signal,
      },
    )
    const payload = (await response.json().catch(() => null)) as {
      status?: number
      info?: string
      message?: string
      data?: {
        source?: string
        voice_name?: string
        voice_id?: string
        speed?: number
        style?: string
        descriptors?: string[]
        changed?: boolean
        note?: string
        points_charged?: number
        voice_profile_version?: string | number
        profile_version?: string | number
        version?: string | number
        updated_at?: string | number
      }
    } | null
    const data = payload?.data
    if (!response.ok || !data || (payload?.status !== undefined && payload.status < 0)) {
      throw new Error(payload?.info || payload?.message || '音色调整失败')
    }
    if (data.changed === false) {
      return wrap({ ok: false, error: data.note || '音色调整失败' })
    }

    const voiceProfileVersion =
      String(
        data.voice_profile_version ??
          data.profile_version ??
          data.version ??
          data.updated_at ??
          '',
      ).trim() || undefined
    const preview = await playVoicePreview(
      agentId,
      String(args.preview_text ?? ''),
      signal,
      {
        emotion: emotionOf(args) || undefined,
        intensity: intensityOf(args),
        style: args.style ? String(args.style) : undefined,
        voiceProfileVersion,
      },
    )
    return wrap({
      ok: true,
      action,
      source: data.source ?? (action === 'reset' ? 'default' : 'custom'),
      voice_name: data.voice_name ?? '',
      voice_profile_version:
        preview.record.voice_profile_version ?? voiceProfileVersion,
      speed: data.speed ?? 1,
      style: data.style ?? '',
      descriptors: data.descriptors ?? [],
      preview_played: true,
      emotion: emotionOf(args) || undefined,
      intensity: intensityOf(args),
      // 试听语音条渲染数据：随工具结果落库，可重播（界面不标注试听，保持简洁）。
      voice_bar: {
        kind: 'preview',
        ...voiceBarFields(preview.record, preview.duration),
        text: preview.text,
        expression: String(args.expression ?? '').trim() || undefined,
      },
      points_charged: data.points_charged ?? 0,
      note: data.note ?? '',
      hint:
        action === 'reset'
          ? '已恢复角色默认音色并播放试听。问用户这个声音可以吗。'
          : (data.points_charged ?? 0) > 0
            ? '已保存为专属音色并播放试听，本次音色设计已扣 300 积分，要如实告诉用户。问用户满意吗，不满意可以继续调（再次真设计再扣 300 积分）。'
            : '已保存为专属音色并播放试听，本次未扣音色设计积分。问用户满意吗，不满意可以继续调。',
    })
  } catch (error) {
    return wrap({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
