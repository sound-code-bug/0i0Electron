import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  getClientImageReferences,
  getClientImageReferenceCounts,
  type ClientImageReferenceType,
  type ClientImageReferenceAsset,
} from '@/services/api/client-image-reference'
import { attachUrl } from '@/utils/attach'

/**
 * 素材库浏览工具——模型的「衣柜」。
 *
 * 让对话模型能查看素材库中各维度（服装、发型、场景、道具……）的名称列表，
 * 并选择某个素材用于后续出图。模型先用 browse_wardrobe 看有什么，
 * 再把选中的素材 id 传给 generate_selfie 或 generate_image。
 */

export const WARDROBE_TOOL_NAMES = new Set([
  'browse_wardrobe',
  'pick_wardrobe_item',
])

/** 维度中文标签，给模型看的 */
const TYPE_LABELS: Record<ClientImageReferenceType, string> = {
  face: '面部',
  character: '角色',
  action: '动作/姿势',
  expression: '表情',
  hair: '发型',
  garment: '服装',
  body: '身材',
  scene: '场景',
  lighting: '光线',
  props: '道具',
  furniture: '家具',
}

export const WARDROBE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'browse_wardrobe',
      description:
        '浏览素材库（你的衣柜）：查看各维度有哪些可用素材。' +
        '不传 type 时返回各维度的素材数量概览；传了 type 则列出该维度下所有素材的名称和 ID。' +
        '用户说「你衣柜里有什么」「有哪些衣服/发型/场景」「看看素材库」时调用。' +
        '拿到列表后可以告诉用户有什么，或者自己挑一个用 pick_wardrobe_item 选中后出图。',
      parameters: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'face',
              'character',
              'action',
              'expression',
              'hair',
              'garment',
              'body',
              'scene',
              'lighting',
              'props',
              'furniture',
            ],
            description:
              '要浏览的维度。不传则返回各维度的素材数量概览。' +
              'garment=服装、hair=发型、scene=场景、props=道具、expression=表情、action=动作姿势、lighting=光线、furniture=家具',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pick_wardrobe_item',
      description:
        '从素材库中选择一个素材，返回它的图片地址和详情。' +
        '先用 browse_wardrobe 看列表拿到 ID，再用这个工具选中具体素材。' +
        '选中后可以把图片展示给用户，或者作为参考图传给 generate_selfie / generate_image。',
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'integer',
            description: '素材 ID，从 browse_wardrobe 返回的列表中获取',
          },
        },
        required: ['id'],
      },
    },
  },
] as const

export function getWardrobeToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return WARDROBE_TOOLS as unknown as unknown[]
}

function parseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export async function executeWardrobeTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  _context?: { agentId?: number; conversationId?: string },
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  const args = parseArgs(call.arguments)

  if (call.name === 'browse_wardrobe') {
    return executeBrowse(args, fail)
  }

  if (call.name === 'pick_wardrobe_item') {
    return executePick(args, fail)
  }

  return fail({ ok: false, error: `未知的素材库工具: ${call.name}` })
}

/** 浏览素材库：概览或列出某个维度 */
async function executeBrowse(
  args: Record<string, unknown>,
  fail: (payload: Record<string, unknown>) => ToolResultPayload,
): Promise<ToolResultPayload> {
  const type = String(args.type ?? '').trim() as ClientImageReferenceType | ''

  try {
    // 没有指定维度 → 返回各维度概览
    if (!type) {
      const res = await getClientImageReferenceCounts()
      if (res.status !== 200) {
        return fail({ ok: false, error: res.info || '获取素材库概览失败' })
      }

      const counts = res.data ?? {}
      const overview = Object.entries(TYPE_LABELS).map(([key, label]) => ({
        type: key,
        label,
        count: (counts as Record<string, number>)[key] ?? 0,
      }))

      return fail({
        ok: true,
        message:
          '素材库各维度概览。要查看某个维度的具体素材，再次调用 browse_wardrobe 并传入 type。',
        categories: overview,
        total: overview.reduce((sum, item) => sum + item.count, 0),
      })
    }

    // 指定维度 → 列出该维度的全部素材名称
    const res = await getClientImageReferences(type)
    if (res.status !== 200) {
      return fail({ ok: false, error: res.info || '获取素材列表失败' })
    }

    const items = (res.data ?? []).map((asset: ClientImageReferenceAsset) => ({
      id: asset.id,
      title: asset.title || '(未命名)',
      prompt: asset.prompt || undefined,
    }))

    return fail({
      ok: true,
      type,
      label: TYPE_LABELS[type] || type,
      count: items.length,
      items,
      message:
        items.length > 0
          ? `${TYPE_LABELS[type] || type}维度共 ${items.length} 个素材。要选用某个素材，调用 pick_wardrobe_item 传入 id。`
          : `${TYPE_LABELS[type] || type}维度暂无素材。`,
    })
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/** 选择一个素材，返回详情和图片地址 */
async function executePick(
  args: Record<string, unknown>,
  fail: (payload: Record<string, unknown>) => ToolResultPayload,
): Promise<ToolResultPayload> {
  const id = Number(args.id)
  if (!id || !Number.isFinite(id)) {
    return fail({ ok: false, error: '请传入有效的素材 id' })
  }

  try {
    // 从全部素材中找到这个 id（客户端接口不支持按 id 查单条，遍历一下）
    const res = await getClientImageReferences()
    if (res.status !== 200) {
      return fail({ ok: false, error: res.info || '获取素材失败' })
    }

    const asset = (res.data ?? []).find(
      (item: ClientImageReferenceAsset) => item.id === id,
    )
    if (!asset) {
      return fail({ ok: false, error: `未找到 id=${id} 的素材` })
    }

    const imageUrl = asset.image ? attachUrl(asset.image) : ''

    return fail({
      ok: true,
      id: asset.id,
      type: asset.type,
      label: TYPE_LABELS[asset.type as ClientImageReferenceType] || asset.type,
      title: asset.title || '(未命名)',
      image_url: imageUrl,
      prompt: asset.prompt || undefined,
      message:
        `已选中${TYPE_LABELS[asset.type as ClientImageReferenceType] || asset.type}素材「${asset.title}」。` +
        (imageUrl
          ? `图片地址：${imageUrl}，可以展示给用户，也可以作为参考图用于出图。`
          : '该素材没有图片。'),
      markdown: imageUrl ? `![${asset.title}](${imageUrl})` : undefined,
    })
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
