import type { ToolResultPayload } from '@/services/api/client-chat'
import {
  getClientImageReferences,
  getClientImageReferenceCounts,
  type ClientImageReferenceType,
  type ClientImageReferenceAsset,
} from '@/services/api/client-image-reference'
import { attachUrl } from '@/utils/attach'

/**
 * 素材库工具——模型的「衣柜」。
 *
 * 一个工具承担三件事：浏览各维度素材、按关键词搜索、按 id 取图。
 * 取到的素材图片通过 markdown 直接发进对话，或把素材特征写进出图工具。
 */

export const WARDROBE_TOOL_NAMES = new Set(['browse_wardrobe'])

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
        '素材库（你的衣柜）：浏览、搜索和选取素材，一个工具完成全部操作。' +
        '不传 id 时浏览/搜索：不传参数返回各维度数量概览；' +
        '传 type 列出该维度素材；传 keyword 按名称/描述搜索（可与 type 组合）；' +
        '结果分页返回，用 offset 翻页直到 has_more=false 就能看完全部内容。' +
        '传 id 时选取：返回该素材的图片地址和 markdown，把 markdown 原样写进回复正文，' +
        '用户就能在对话里看到这张素材图。' +
        '用户说「你衣柜里有什么」「有哪些衣服/发型/场景/姿势」「有没有 XX」「把 XX 发我」时调用。' +
        '当用户要的是素材库里那件东西的现成图片（「挑一件发给我」「把那件发我看看」「你选一个喜欢的发我」）时，' +
        '先搜索再传 id 取图，把 markdown 发进正文——不要用 generate_selfie 重新画一张；' +
        '只有用户明确要「穿上这件」「换装效果」「拍一张穿它的照片」时才出图。' +
        '用户描述一个姿势（如「鸭子坐」「手放颈肩」）或造型时，也可以先搜索对应维度，' +
        '看素材库里有没有现成参考；有就传 id 取图，没有就直接按用户描述出图。' +
        '重要：素材库是应用内的数据，不是一个文件夹或电脑屏幕上的窗口。' +
        '不要用 desktop_observe、desktop_control 或终端命令去"找素材"，也不要打开浏览器去找——直接调用本工具。',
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
              '要浏览的维度。不传则返回各维度的素材数量概览（或跨维度搜索）。' +
              'garment=服装、hair=发型、scene=场景、props=道具、expression=表情、action=动作姿势、lighting=光线、furniture=家具',
          },
          keyword: {
            type: 'string',
            description:
              '搜索关键词，匹配素材名称或图片描述，例如「牛仔外套」「鸭子坐」「海边」。' +
              '不传 type 时跨所有维度搜索；传了 type 只在该维度内搜索',
          },
          id: {
            type: 'integer',
            description:
              '素材 ID：传了就返回这个素材的详情、图片地址和 markdown（用于发给用户或作为出图参考）；' +
              '不传则浏览/搜索列表',
          },
          offset: {
            type: 'integer',
            description: '分页偏移，默认 0。有 has_more=true 时把 next_offset 传回这里继续翻页',
          },
          limit: {
            type: 'integer',
            description: '每页返回条数，默认 40，最大 200',
          },
        },
        required: [],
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

  // 一个工具两用：传 id 即取图，不传 id 则浏览/搜索。
  if (call.name === 'browse_wardrobe') {
    if (Number(args.id) > 0) {
      return executePick(args, fail)
    }
    return executeBrowse(args, fail)
  }

  return fail({ ok: false, error: `未知的素材库工具: ${call.name}` })
}

/** 单页默认条数与上限：素材库有数千条，必须分页，避免一次塞爆上下文 */
const PAGE_DEFAULT = 40
const PAGE_MAX = 200

/** 按维度拉取素材；不传维度时一次拉全部（客户端接口没有搜索/分页能力） */
async function fetchAssets(
  type?: ClientImageReferenceType,
): Promise<{ ok: true; assets: ClientImageReferenceAsset[] } | { ok: false; error: string }> {
  const res = await getClientImageReferences(type)
  if (res.status !== 200) {
    return { ok: false, error: res.info || '获取素材失败' }
  }
  return { ok: true, assets: res.data ?? [] }
}

/** 关键词匹配素材名称或描述（不区分大小写） */
function matchesKeyword(asset: ClientImageReferenceAsset, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase()
  if (!needle) return true
  return (
    String(asset.title ?? '').toLowerCase().includes(needle) ||
    String(asset.prompt ?? '').toLowerCase().includes(needle)
  )
}

function toItem(asset: ClientImageReferenceAsset) {
  return {
    id: asset.id,
    type: asset.type,
    title: asset.title || '(未命名)',
    prompt: asset.prompt || undefined,
  }
}

/**
 * 浏览 / 搜索素材库。
 *
 * 三种用法：
 * - 无参数：各维度数量概览（告诉模型总共有什么）
 * - type（可带 keyword）：该维度素材列表
 * - 只有 keyword：跨所有维度搜索
 * 列表统一分页返回（offset/limit），并给出 has_more / next_offset 供翻页；
 * 全部拉完即可「查看所有内容」。
 */
async function executeBrowse(
  args: Record<string, unknown>,
  fail: (payload: Record<string, unknown>) => ToolResultPayload,
): Promise<ToolResultPayload> {
  const rawType = String(args.type ?? '').trim()
  const type = rawType in TYPE_LABELS ? (rawType as ClientImageReferenceType) : ''
  const keyword = String(args.keyword ?? '').trim()
  const offset = Math.max(0, Math.floor(Number(args.offset) || 0))
  const limit = Math.min(
    PAGE_MAX,
    Math.max(1, Math.floor(Number(args.limit) || PAGE_DEFAULT)),
  )

  try {
    // 无维度、无关键词 → 各维度概览
    if (!type && !keyword) {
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
          '素材库各维度概览。可以传 type 查看某个维度的素材列表，传 keyword 搜索素材，' +
          '或同时传 type + keyword 只在某个维度内搜索；列表分页返回，用 offset 翻页可看完全部内容。',
        categories: overview,
        total: overview.reduce((sum, item) => sum + item.count, 0),
      })
    }

    const fetched = await fetchAssets(type || undefined)
    if (!fetched.ok) {
      return fail({ ok: false, error: fetched.error })
    }

    const matched = keyword
      ? fetched.assets.filter((asset) => matchesKeyword(asset, keyword))
      : fetched.assets
    const page = matched.slice(offset, offset + limit)
    const hasMore = offset + page.length < matched.length

    const scope = type ? `${TYPE_LABELS[type] || type}维度` : '全部维度'
    const keywordHint = keyword ? `，关键词「${keyword}」` : ''
    return fail({
      ok: true,
      ...(type ? { type, label: TYPE_LABELS[type] } : {}),
      ...(keyword ? { keyword } : {}),
      total: matched.length,
      offset,
      limit,
      count: page.length,
      has_more: hasMore,
      ...(hasMore ? { next_offset: offset + page.length } : {}),
      items: page.map(toItem),
      message:
        page.length > 0
          ? `${scope}${keywordHint}共 ${matched.length} 个素材，本页 ${page.length} 个。` +
            (hasMore
              ? `还有更多，把 offset 设为 ${offset + page.length} 继续翻页。`
              : '已全部列出。') +
            '要选用某个素材，再次调用本工具并把它的 id 传进来。'
          : `${scope}${keywordHint}没有匹配的素材。` +
            (keyword ? '换一个更短或更通用的关键词再试。' : ''),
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
    // 带 type 时只拉该维度，避免素材库很大时每次选中都取回全部记录
    const requestedType = String(args.type ?? '').trim()
    const res = await getClientImageReferences(
      requestedType in TYPE_LABELS
        ? (requestedType as ClientImageReferenceType)
        : undefined,
    )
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
    // 素材标题里的方括号/圆括号会破坏 Markdown 图片语法，先替换成空格
    const safeTitle = String(asset.title || '素材').replace(/[[\]()]/g, ' ').trim()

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
          ? `把返回的 markdown 原样写进回复正文，用户就能在对话里看到这张素材图；` +
            `若要按它出图，把它的姿势/服装/场景特征写进出图工具的描述。`
          : '该素材没有图片。'),
      markdown: imageUrl ? `![${safeTitle}](${imageUrl})` : undefined,
    })
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
