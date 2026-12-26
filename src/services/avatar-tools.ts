import type { ToolResultPayload } from '@/services/api/client-chat'
import { clientFetch } from '@/services/api'
import { resolveApiBaseURL } from '@/utils/request'
import { executeImageTool } from '@/services/image-tools'

/**
 * 专属头像覆盖工具。
 *
 * 与调音色同构：服务器角色默认头像（agents.avatar）永不改写，
 * 换头像只保存当前用户对该角色的专属覆盖
 * （chat_user_settings.settings.avatar_preferences.{agent_id}），
 * 显示优先级专属 > 默认，恢复默认删覆盖。是否调用由大模型决策，
 * 本文件只负责执行：用图保存 / 按描述生成后保存 / 恢复默认，
 * 成功后广播事件让会话列表、消息气泡、右侧角色卡即时刷新。
 */

export const AVATAR_TOOL_NAMES = new Set(['set_agent_avatar'])

export const AVATAR_PREFERENCE_CHANGED_EVENT =
  'agent-avatar-preference-changed'

export interface AvatarPreferenceChangedDetail {
  agentId: number
  /** 生效头像路径（专属或默认），空字符串表示回落首字 */
  effectiveAvatar: string
  avatarOverride: string | null
  defaultAvatar: string
}

export function notifyAvatarPreferenceChanged(
  detail: AvatarPreferenceChangedDetail,
): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<AvatarPreferenceChangedDetail>(
      AVATAR_PREFERENCE_CHANGED_EVENT,
      { detail },
    ),
  )
}

export const AVATAR_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'set_agent_avatar',
      description:
        '更换你自己的头像。每个角色在服务器上有默认头像；用户要求换头像时调用，例如“给你换个头像”“换一张头像”“用这张图当头像”“恢复默认头像”。这只保存该用户对你的专属头像，不会改变服务器默认头像，其他人看到的仍是原头像。用户给了图片就把图片路径放进 image_path；没给图就把想要的样子写进 description，系统会生成一张方形头像图并保存；恢复默认用 action=reset。用户提出更换时必须调用本工具，不得以角色人设拒绝或只口头答应；调用完成后再以角色口吻问用户满意吗。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['set', 'reset'],
            description: 'set=换成新头像；reset=恢复服务器默认头像。默认 set。',
          },
          image_path: {
            type: 'string',
            description:
              '已有图片的本站附件路径（attach/...），例如用户上传图或刚生成的图片路径。有图时优先用它，不要重新生成。',
          },
          description: {
            type: 'string',
            description:
              '没给图时想要的头像样子，例如“蓝发少女，微笑，方形头像构图，清新动漫风”。系统按此生成头像图。',
          },
        },
        required: [],
      },
    },
  },
] as const

export function getAvatarToolDefs(): unknown[] {
  return AVATAR_TOOLS as unknown as unknown[]
}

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

interface AvatarPreferencePayload {
  status?: number
  info?: string
  message?: string
  data?: {
    ok?: boolean
    error?: string
    effective_avatar?: string
    avatar_override?: string | null
    default_avatar?: string
    source?: string
  }
}

async function postAvatarPreference(
  agentId: number,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<NonNullable<AvatarPreferencePayload['data']>> {
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/avatar/preference`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent_id: agentId, ...body }),
      signal,
    },
  )
  const payload = (await response
    .json()
    .catch(() => null)) as AvatarPreferencePayload | null
  const data = payload?.data
  if (
    !response.ok ||
    !data ||
    data.ok === false ||
    (payload?.status !== undefined && payload.status < 0)
  ) {
    throw new Error(
      data?.error || payload?.info || payload?.message || '头像保存失败',
    )
  }
  return data
}

async function resetAvatarPreference(
  agentId: number,
  signal?: AbortSignal,
): Promise<NonNullable<AvatarPreferencePayload['data']>> {
  const response = await clientFetch(
    `${resolveApiBaseURL()}/client/avatar/preference/reset`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agent_id: agentId }),
      signal,
    },
  )
  const payload = (await response
    .json()
    .catch(() => null)) as AvatarPreferencePayload | null
  const data = payload?.data
  if (!response.ok || !data || (payload?.status !== undefined && payload.status < 0)) {
    throw new Error(payload?.info || payload?.message || '恢复默认头像失败')
  }
  return data
}

/** 手动换头像/恢复默认与工具共用：保存后广播刷新事件。 */
export async function saveAvatarPreference(
  agentId: number,
  path: string,
  source: 'upload' | 'generated' | 'custom' = 'upload',
): Promise<AvatarPreferenceChangedDetail> {
  const data = await postAvatarPreference(agentId, { path, source })
  const detail: AvatarPreferenceChangedDetail = {
    agentId,
    effectiveAvatar: data.effective_avatar ?? path,
    avatarOverride: data.avatar_override ?? path,
    defaultAvatar: data.default_avatar ?? '',
  }
  notifyAvatarPreferenceChanged(detail)
  return detail
}

export async function clearAvatarPreference(
  agentId: number,
): Promise<AvatarPreferenceChangedDetail> {
  const data = await resetAvatarPreference(agentId)
  const detail: AvatarPreferenceChangedDetail = {
    agentId,
    effectiveAvatar: data.effective_avatar ?? data.default_avatar ?? '',
    avatarOverride: null,
    defaultAvatar: data.default_avatar ?? '',
  }
  notifyAvatarPreferenceChanged(detail)
  return detail
}

export async function executeAvatarTool(
  call: { tool_call_id: string; name: string; arguments: string },
  context?: {
    signal?: AbortSignal
    agentId?: number
    agentName?: string
    agentAvatar?: string
    conversationId?: string
    userImages?: string[]
    currentUserImages?: string[]
    historyImages?: Array<{ type: string; url: string }>
  },
): Promise<ToolResultPayload> {
  const wrap = (content: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(content),
  })
  const agentId = context?.agentId
  if (!agentId) {
    return wrap({ ok: false, error: '当前对话没有绑定角色，无法换头像' })
  }
  const args = parseArgs(call.arguments)
  const action = args.action === 'reset' ? 'reset' : 'set'

  try {
    if (action === 'reset') {
      const detail = await clearAvatarPreference(agentId)
      return wrap({
        ok: true,
        action,
        effective_avatar: detail.effectiveAvatar,
        default_avatar: detail.defaultAvatar,
        hint: '已恢复服务器默认头像。问用户这个头像可以吗。',
      })
    }

    let imagePath = String(args.image_path ?? '').trim()
    let source: 'upload' | 'generated' | 'custom' = 'custom'
    if (!imagePath) {
      const description = String(args.description ?? '').trim()
      if (!description) {
        return wrap({
          ok: false,
          error: '换头像需要 image_path（已有图片）或 description（生成描述）',
        })
      }
      // 按描述生成：走现有图片生成链路（计费/模型配置与 generate_image 一致），
      // 拿到落盘路径后再保存为专属头像，不另起生成通道。
      const generated = await executeImageTool(
        {
          tool_call_id: `${call.tool_call_id}-avatar-image`,
          name: 'generate_image',
          arguments: JSON.stringify({
            prompt: `方形头像构图，人物面部居中清晰，适合裁剪为圆形头像。${description}`,
          }),
        },
        context,
      )
      const parsed = JSON.parse(generated.content || '{}') as {
        ok?: boolean
        image_url?: string
        error?: string
      }
      if (parsed.ok === false || !parsed.image_url) {
        return wrap({
          ok: false,
          error: parsed.error || '头像图片生成失败，未保存专属头像',
        })
      }
      imagePath = parsed.image_url
      source = 'generated'
    }

    const detail = await saveAvatarPreference(agentId, imagePath, source)
    return wrap({
      ok: true,
      action,
      effective_avatar: detail.effectiveAvatar,
      avatar_override: detail.avatarOverride,
      default_avatar: detail.defaultAvatar,
      hint: '已保存为该用户的专属头像，服务器默认头像未改变。问用户满意吗，不满意可以再换。',
    })
  } catch (error) {
    return wrap({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
