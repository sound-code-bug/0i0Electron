import type { ToolResultPayload } from '@/services/api/client-chat'
import { generateClientImage, getAgentInfo } from '@/services/api/client-chat'
import { attachUrl } from '@/utils/attach'
import { prepareIconReference } from '@/utils/image-reference'

/**
 * 出图工具。
 *
 * 角色想「发一张自己的照片」时用它：样貌固定来自头像（保脸参考图），
 * 只改变场景/姿势/服装/光线。返回 markdown 图片语法，
 * 模型把它写进回复，图片就会出现在对话气泡里。
 */

export const IMAGE_TOOL_NAMES = new Set(['generate_selfie'])

export const IMAGE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'generate_selfie',
      description:
        '生成角色自己的照片（自拍/半身/全身）。样貌严格取自角色头像：发色、瞳色、发型、五官、性别都不变，' +
        '只改变场景、姿势、服装和光线。用户说「自拍」「发张你的照片」「让我看看你」「你长什么样」时调用。' +
        '生成成功后必须把返回的 markdown 原样写进回复正文，图片才会显示在对话里；不要只发路径。',
      parameters: {
        type: 'object',
        properties: {
          scene: {
            type: 'string',
            description: '场景、姿势、服装和光线，例如「在窗边穿蓝色连衣裙，傍晚的暖光」',
          },
          prompt: {
            type: 'string',
            description: '可选，完整画面描述；不传时用 scene 自动拼接',
          },
          size: {
            type: 'string',
            enum: ['1024x1024', '768x1344', '1344x768'],
            description: '图片尺寸，默认 768x1344（竖图）',
          },
        },
        required: ['scene'],
      },
    },
  },
] as const

export function getImageToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return IMAGE_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function resolveAgentAvatar(context?: {
  agentId?: number
  conversationId?: string
  agentAvatar?: string
}): Promise<string> {
  if (context?.agentAvatar) return context.agentAvatar
  if (!context?.agentId || !context?.conversationId) return ''

  try {
    const res = await getAgentInfo(context.conversationId, context.agentId)
    return String(res.data?.agent_icon ?? '')
  } catch {
    return ''
  }
}

export async function executeImageTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: {
    agentId?: number
    conversationId?: string
    agentAvatar?: string
  },
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  const args = parseArgs(call.arguments)
  const scene = String(args.scene ?? '').trim()
  const customPrompt = String(args.prompt ?? '').trim()
  if (!scene && !customPrompt) {
    return fail({ ok: false, error: '缺少画面描述' })
  }

  const avatar = await resolveAgentAvatar(context)
  if (!avatar) {
    return fail({ ok: false, error: '角色还没有头像，无法保证自拍和本人一致' })
  }

  let reference = ''
  try {
    reference = await prepareIconReference(attachUrl(avatar))
  } catch {
    reference = ''
  }

  const prompt = [
    customPrompt || scene,
    '保持与参考图完全同一个人：发色、瞳色、发型、五官、肤色、性别不改变，只改变场景、姿势、服装和光线。',
  ].join('；')

  try {
    const res = await generateClientImage({
      prompt,
      size: String(args.size ?? '768x1344'),
      ...(reference ? { images: [reference] } : {}),
      ...(context?.agentId ? { agentId: context.agentId } : {}),
      ...(context?.conversationId ? { uuid: context.conversationId } : {}),
    })

    const imageUrl = String(res.data?.image_url ?? '').trim()
    if (res.status !== 200 || !imageUrl) {
      return fail({ ok: false, error: res.info || '图片生成失败' })
    }

    return fail({
      ok: true,
      image_url: imageUrl,
      markdown: `![自拍](${imageUrl})`,
      message: '图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。',
    })
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
