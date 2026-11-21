import type { ToolResultPayload } from '@/services/api/client-chat'
import type { ImageStrategy } from '@/services/image-strategy'
import { generateClientImage, getAgentInfo } from '@/services/api/client-chat'
import { getGroupMemberStates } from '@/services/api/client-groups'
import { getAgents } from '@/services/api/client-characters'
import { saveGeneratedImageLocally } from '@/services/generated-image-store'
import { attachUrl } from '@/utils/attach'
import {
  effectiveBodyProfileFields,
  loadBodyReference,
} from '@/utils/body-profile'
import {
  BACKGROUND_NEGATIVE_PROMPT,
  enhanceBackground,
  isPlainBackgroundRequest,
} from '@/services/image-scene'
import {
  clampImageForModel,
  prepareBodyReference,
  prepareIconReference,
} from '@/utils/image-reference'

/**
 * 出图工具。
 *
 * 角色想「发一张自己的照片」时用它：样貌固定来自头像（保脸参考图），
 * 只改变场景/姿势/服装/光线。返回 markdown 图片语法，
 * 模型把它写进回复，图片就会出现在对话气泡里。
 */

export const IMAGE_TOOL_NAMES = new Set(['generate_selfie', 'generate_image'])

type SelfieFraming = 'upper_body' | 'full_body' | 'close_up'

type ImageStyle =
  | 'realistic'
  | 'anime'
  | 'oil'
  | 'watercolor'
  | 'pixel'
  | '3d'
  | 'none'

const IMAGE_STYLES: ImageStyle[] = [
  'realistic',
  'anime',
  'oil',
  'watercolor',
  'pixel',
  '3d',
  'none',
]

/** 默认真人写实；只有用户明确点名画风时才由模型传其他值 */
function readStyle(value: unknown): ImageStyle {
  const raw = String(value ?? '').trim()
  return (IMAGE_STYLES as string[]).includes(raw)
    ? (raw as ImageStyle)
    : 'realistic'
}

function readGeneralStyle(value: unknown): ImageStyle {
  const raw = String(value ?? '').trim()
  return (IMAGE_STYLES as string[]).includes(raw)
    ? (raw as ImageStyle)
    : 'none'
}

/** 取景描述：直接写进出图 prompt，比只靠「半身」两个字更稳 */
const FRAMING_PROMPTS: Record<SelfieFraming, string> = {
  upper_body:
    '半身取景，画面到腰部以上，重点展示上身服装、版型和整体搭配；保持头像里的头肩比例，脖子不过长；人物穿着完整，不裸露',
  full_body:
    '全身取景，头顶到鞋底完整入镜，镜头平视（不要仰拍、不要广角），人物占画面高度约75-80%，头顶和脚下留有自然留白。',
  close_up: '近景头肩取景，突出面部、表情与领口细节；人物穿着完整',
}

/** 默认 4:3 横图；用户明确指定时才使用 1:1、3:4 或 16:9。 */
const ALLOWED_SIZES = new Set([
  '1024x1024',
  '1024x768',
  '768x1024',
  '1344x768',
])

function readFraming(value: unknown): SelfieFraming | '' {
  const raw = String(value ?? '').trim()
  return raw === 'upper_body' || raw === 'full_body' || raw === 'close_up'
    ? raw
    : ''
}

export const IMAGE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'generate_selfie',
      description:
        '生成角色自己的照片（自拍/半身/全身）。样貌严格取自角色头像：发色、瞳色、发型、五官、性别都不变，' +
        '只改变场景、姿势、服装和光线。' +
        '用户说「自拍」「发张你的照片」「让我看看你」「你长什么样」时调用；' +
        '用户让你「换衣服」「换装」「试穿」「换一身」「看看这身」「要上身/半身效果」时也必须调用，' +
        '并在 scene 里写清新服装和取景，不要只回文字，也不要反问用户想换什么。' +
        '用户用不带括号的祈使句对你说话时，默认是在要求你（角色）自己做，不是让用户做。' +
        '用户没指定款式时，按角色性格、身份和当前场景自己挑一套。' +
        '如果用户发了衣服/造型参考图并要求照着这件做，必须把 use_user_image 设为 true，' +
        '让工具把用户这张图作为服装参考；不要只凭文字描述衣服。' +
        '如果用户要求和别人一起拍（「和 XX 拍张自拍」「我们俩」），把对方名字填进 companions，不要只画你自己。' +
        '本工具只使用后台已配置的图片模型；用户明确指定后台模型时，把模型标识填进 model。' +
        '如果用户提供的是外部 API 地址/密钥（例如让某个第三方模型出图），不要用本工具冒充，' +
        '应改用 run_script 调用用户给的 API。' +
        '如果 use_user_image 相关调用失败，不要去掉这个参数重试成纯文字图；先如实报错。' +
        '默认 style=realistic：输出真人写实照片（真实皮肤、自然光影、相机实拍质感），' +
        '即使头像本身是二次元/CG，也要把同一个人转成真人照片；' +
        '只有用户明确要求动漫、油画、水彩、像素或 3D 时才改 style，不要擅自换画风。' +
        '背景地点写进 background，色调/光线/氛围写进 mood；不要每张都重复窗边、卧室、暖光、柔光。' +
        '生成成功后必须把返回的 markdown 原样写进回复正文，图片才会显示在对话里；不要只发路径。' +
        '生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；' +
        '用户之后让你「再看一下那张图」「照着刚才那张再改」时，用 desktop_read_file 读 local_path 就能看到图片本身。',
      parameters: {
        type: 'object',
        properties: {
          scene: {
            type: 'string',
            description:
              '角色在做什么、姿势、服装和情绪，例如「在窗边穿蓝色连衣裙，微微偏头笑」。换装时写清新衣服的款式、颜色和材质',
          },
          background: {
            type: 'string',
            description:
              '背景地点、时间、天气和环境细节。用户指定地点时照写；没有指定时换一个和最近不同的地点，不要总是窗边/卧室/沙发',
          },
          mood: {
            type: 'string',
            description:
              '色调、光线和氛围关键词，例如「冷蓝晨光、低饱和、薄雾」。用户指定氛围时传入；不传则由工具按场景轮换，避免每张都是暖光柔光',
          },
          prompt: {
            type: 'string',
            description: '可选，完整画面描述；不传时用 scene 自动拼接',
          },
          framing: {
            type: 'string',
            enum: ['upper_body', 'full_body', 'close_up'],
            description:
              '取景。用户说「上身效果」「半身」「看看这身」时用 upper_body；「全身」用 full_body；脸部特写用 close_up。不传则自动',
          },
          style: {
            type: 'string',
            enum: ['realistic', 'anime', 'oil', 'watercolor', 'pixel', '3d'],
            description:
              '画风，默认 realistic（真人写实照片）。只有用户明确要求动漫/油画/水彩/像素/3D 时才改；普通自拍、换装都不要传其他值',
          },
          use_user_image: {
            type: 'boolean',
            description:
              '用户发了衣服/造型/参考图并要求照着生成时设为 true：把用户最近发送的图作为服装参考（只取服装和造型），头像仍是身份参考。普通自拍不要设',
          },
          model: {
            type: 'string',
            description:
              '可选，后台已配置的图片模型标识（用户明确指定模型时传入）。外部 API 的 base URL/Key 不走这里，需用 run_script',
          },
          size: {
            type: 'string',
            enum: ['1024x1024', '1024x768', '768x1024', '1344x768'],
            description:
              '默认使用 4:3 横图 1024x768；只有用户明确要求 1:1、3:4 竖图或 16:9 时才改。不要擅自使用 1:1',
          },
          companions: {
            type: 'array',
            items: { type: 'string' },
            description:
              '画面里除你以外还要出现的人，只填用户点名的名字（如「和无限拍张自拍」填 ["无限"]）。不要编造用户没提的人',
          },
        },
        required: ['scene'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description:
        '生成任意内容的图片，包括插画、风景、产品图、海报、壁纸、封面、图标、场景图、建筑、物体和虚构画面。' +
        '用户要求的内容不是“角色本人的自拍/照片/换装照”时优先使用本工具。' +
        '必须忠实保留用户指定的主体、数量、构图、文字、场景和画风。' +
        '默认不要自动把主体替换成角色本人，也不要套用自拍取景或人物体型约束。' +
        '例外：用户要的是“合照 / 合影 / 群里这几个人 / 我们几个人 / 指定角色同框”时，' +
        '画面里的人物必须是这些角色本人——工具会自动带上他们的头像作为参考图，' +
        '并把对方名字填进 companions；' +
        '你只负责把 prompt 写清楚：谁在哪个位置、穿什么、做什么，不要另编长相描述。' +
        '用户提供参考图并要求基于参考图创作时，设置 use_user_image=true。' +
        '生成成功后必须把返回的 markdown 原样写进回复正文。' +
        '生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；' +
        '之后需要再看这张图（例如用户让你基于它继续改、或确认画成了什么样），用 desktop_read_file 读 local_path 即可看到图片本身。',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description:
              '完整、具体的图片提示词。保留用户要求的全部关键内容，可补充有助于成像的构图、光线和细节。',
          },
          negative_prompt: {
            type: 'string',
            description: '可选的负面提示词，只写用户明确不想要的内容。',
          },
          style: {
            type: 'string',
            enum: ['none', 'realistic', 'anime', 'oil', 'watercolor', 'pixel', '3d'],
            description:
              'none 表示完全按用户描述，不额外强制画风；用户明确指定画风时才改。',
          },
          size: {
            type: 'string',
            enum: ['1024x1024', '1024x768', '768x1024', '1344x768'],
            description: '默认 4:3 横图 1024x768；用户明确指定比例时再改。',
          },
          use_user_image: {
            type: 'boolean',
            description: '用户提供参考图并要求基于它创作时设为 true。',
          },
          companions: {
            type: 'array',
            items: { type: 'string' },
            description:
              '画面里还要出现的人，只填用户点名的名字',
          },
          model: {
            type: 'string',
            description: '可选，用户明确指定后台已配置的图片模型时传入。',
          },
        },
        required: ['prompt'],
      },
    },
  },
] as const

export function getImageToolDefs(): unknown[] {
  if (typeof window === 'undefined') return []
  return IMAGE_TOOLS as unknown as unknown[]
}

/**
 * 出图成功后把图片另存到安装目录 images/YYYYMMDD/，并把本地路径写进结果。
 *
 * 图片本体仍在服务端（气泡用 image_url 显示）；本地那份是给模型回头
 * 「再看一眼」用的：desktop_read_file 可以直接把它读成多模态图片。
 */
async function attachLocalCopy(
  payload: Record<string, unknown>,
  imageUrl: string,
): Promise<Record<string, unknown>> {
  const stored = await saveGeneratedImageLocally(imageUrl)
  if (!stored.ok || !stored.path) {
    return {
      ...payload,
      local_path: '',
      local_dir: '',
      local_error: stored.error || '本地保存失败',
    }
  }
  return {
    ...payload,
    local_path: stored.path,
    local_dir: stored.dir || '',
    local_hint:
      `图片已另存到 ${stored.path}。之后要再看这张图，用 desktop_read_file 读这个路径；` +
      `要找当天其它生成的图片，用 desktop_list_dir 列 ${stored.dir || '该目录'}。`,
  }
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

/** 模型误发空参数时，用本轮原文恢复一个可执行的图片描述。 */
function fallbackImagePrompt(
  userText: unknown,
  kind: 'selfie' | 'image',
): string {
  const text = String(userText ?? '')
    .replace(/^生成图片[：:]\s*/u, '')
    .trim()
  if (text !== '') return text.slice(0, 4000)

  return kind === 'selfie'
    ? '角色在当前场景自然自拍，半身取景，保持头像中的同一人物外貌'
    : '根据用户当前对话创作一张自然、完整的图片'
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

export interface ImageToolContext {
  agentId?: number
  conversationId?: string
  /** 当前说话角色，用于自我介绍式的身份映射 */
  agentName?: string
  agentAvatar?: string
  /** 群聊：本轮画面里可能要出现其他成员 */
  isGroup?: boolean
  /** 本轮用户原文：模型误发空参数时用于恢复图片描述 */
  userText?: string
  userImages?: string[]
  imageStrategy?: ImageStrategy
}

interface CastMember {
  name: string
  avatar: string
}

/** 「合照 / 我们 / 大家」这类必须逐个还原角色的请求 */
const CAST_REQUEST_RE =
  /合照|合影|合拍|集体照|全家福|你们[三四两]?个|我们[三四两二]?个|咱们|大家一起|一起拍|一起照|几个人|所有人/

/**
 * 本轮画面里应该出现哪些角色、各自长什么样。
 *
 * 群聊向服务端要成员头像；单聊只有当前角色。
 * 拿不到成员列表时退回「只保当前角色」，不要让整次生成失败。
 */
async function resolveCast(context?: ImageToolContext): Promise<CastMember[]> {
  const own: CastMember = {
    name: String(context?.agentName ?? '').trim(),
    avatar: String(context?.agentAvatar ?? '').trim(),
  }
  if (!context?.isGroup || !context.conversationId) {
    return own.avatar ? [own] : []
  }

  try {
    const res = await getGroupMemberStates(context.conversationId)
    const members = (res.data?.members ?? [])
      .map((member) => ({
        name: String(member.name ?? '').trim(),
        avatar: String(member.icon ?? '').trim(),
      }))
      .filter((member) => member.name !== '' && member.avatar !== '')
    if (members.length > 0) return members
  } catch {
    // 群成员状态拿不到（离线/接口异常）时退回只保当前角色
  }

  return own.avatar ? [own] : []
}

/** 模型点名的"画面里还有谁"（本平台角色名） */
function readCompanionNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => String(item ?? '').trim())
    .filter((name) => name !== '')
    .slice(0, 3)
}

/** 按名称在角色库里找头像：精确同名才算，避免"小黑"匹配到"黑夜传说" */
async function findAgentAvatarByName(name: string): Promise<CastMember | null> {
  try {
    const res = await getAgents({ keyword: name, category: 1, pageSize: 5 })
    const list = res.data?.data ?? []
    const exact = list.find((agent) => String(agent.name ?? '').trim() === name)
    const avatar = String(exact?.avatar ?? '').trim()
    return avatar !== '' ? { name, avatar } : null
  } catch {
    return null
  }
}

/**
 * 把点名的人解析成参考图。
 *
 * 只在能拿到头像时才产出参考图：本对话/群内成员优先，其次查平台角色库的同名角色。
 * 查不到就跳过，不针对"没有参考图的人"另做任何处理——交给提示词原文。
 */
async function resolveNamedCast(
  names: string[],
  known: CastMember[],
): Promise<CastMember[]> {
  const byName = new Map(known.map((member) => [member.name, member]))
  const resolved: CastMember[] = []
  for (const name of names) {
    if (resolved.some((member) => member.name === name)) continue
    const knownMember = byName.get(name)
    if (knownMember) {
      resolved.push(knownMember)
      continue
    }
    const found = await findAgentAvatarByName(name)
    if (found) resolved.push(found)
  }
  return resolved
}

/** 身份映射提示词：只描述实际发出去的参考图，没参考图的人不做任何特殊处理 */
function buildIdentityPrompt(
  resolved: CastMember[],
  startIndex = 1,
): string {
  if (resolved.length === 0) return ''

  return (
    `【人物身份】画面中的每个人必须与参考图逐一对应：${resolved
      .map((member, index) => `参考图${startIndex + index}=${member.name}`)
      .join('，')}。` +
    '每个角色的脸型、五官、发色、发型、瞳色必须取自已对应那张参考图；' +
    '不得把不同角色的特征混成一个人，不得互换身份，也不得用陌生路人顶替。'
  )
}

/** 读一张 dataURL 图片的宽高比；失败返回 null（不影响生成） */
function readImageAspect(source: string): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(null)
      return
    }
    const image = new window.Image()
    image.onload = () => {
      const w = image.naturalWidth
      const h = image.naturalHeight
      resolve(w > 0 && h > 0 ? w / h : null)
    }
    image.onerror = () => resolve(null)
    image.src = source
  })
}

/** 修图时按原图比例挑最接近的一档，避免原图被裁成 4:3 */
function closestSizeForAspect(aspect: number): string {
  const candidates: Array<{ size: string; ratio: number }> = [
    { size: '768x1024', ratio: 0.75 },
    { size: '1024x1024', ratio: 1 },
    { size: '1024x768', ratio: 4 / 3 },
    { size: '1344x768', ratio: 1.75 },
  ]
  return candidates.reduce((best, item) =>
    Math.abs(Math.log(item.ratio / aspect)) < Math.abs(Math.log(best.ratio / aspect))
      ? item
      : best,
  ).size
}

export async function executeImageTool(
  call: {
    tool_call_id: string
    name: string
    arguments: string
  },
  context?: ImageToolContext,
): Promise<ToolResultPayload> {
  const fail = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  const args = parseArgs(call.arguments)
  if (call.name === 'generate_image') {
    if (
      context?.imageStrategy &&
      context.imageStrategy.intent !== 'image' &&
      context.imageStrategy.intent !== 'retouch'
    ) {
      return fail({
        ok: false,
        error:
          '本轮策略是角色本人照片，请调用 generate_selfie，不要用 generate_image 替换角色身份。',
      })
    }
    // 修图：本轮以用户提供的原图为底，只改指定部分，不套角色身份
    const isRetouch = context?.imageStrategy?.intent === 'retouch'
    const prompt =
      String(args.prompt ?? '').trim() ||
      fallbackImagePrompt(context?.userText, 'image')
    const requestedSize = String(args.size ?? '')
      .trim()
      .toLowerCase()
      .replace('×', 'x')
    let size =
      context?.imageStrategy?.sizeHint &&
      ALLOWED_SIZES.has(context.imageStrategy.sizeHint)
        ? context.imageStrategy.sizeHint
        : requestedSize || '1024x768'
    if (!ALLOWED_SIZES.has(size)) {
      return fail({
        ok: false,
        error:
          '默认使用 4:3 横图 1024x768；只有用户明确指定时才使用 1:1、3:4 或 16:9',
      })
    }
    let sourceImage = isRetouch
      ? String(context?.userImages?.[0] ?? '').trim()
      : ''
    if (isRetouch && sourceImage === '') {
      return fail({
        ok: false,
        error:
          '这轮要改的是原图，但我这边没有收到你的图片；请先把要修改的图片发给我，不要凭空重画一张。',
      })
    }
    // 参考图有 5MB 上限：手机原图直接发会被后端 422，先按最长边 1600 压一次
    if (isRetouch && sourceImage.length > 4_800_000) {
      sourceImage = await clampImageForModel(sourceImage, 1600)
      if (sourceImage.length > 4_800_000) {
        return fail({
          ok: false,
          error: '原图太大，请压缩到 5MB 以内再发给我修改。',
        })
      }
    }
    // 修图沿用原图比例：用户没说比例时不要硬套 4:3，否则会被裁掉
    if (
      isRetouch &&
      !requestedSize &&
      !context?.imageStrategy?.sizeHint
    ) {
      const aspect = await readImageAspect(sourceImage)
      if (aspect) size = closestSizeForAspect(aspect)
    }
    const useUserImage =
      !isRetouch &&
      (context?.imageStrategy?.useUserImage === true ||
        args.use_user_image === true ||
        args.use_user_image === 'true')
    const images = useUserImage
      ? (context?.userImages ?? []).filter(Boolean).slice(0, 4)
      : []

    /*
     * 群像保脸：把每个角色的头像作为参考图，并在提示词里做「参考图N=角色名」映射。
     *
     * 之前这里完全不发角色参考图（只有可选的用户服装图），人物长相实际是模型
     * 现编的：四人合照出来四个人谁也不像，原因就在这里，不是提示词写得不够细。
     */
    const sceneText = [
      prompt,
      String(args.background ?? ''),
      String(args.mood ?? ''),
    ].join(' ')
    const companionNames = isRetouch ? [] : readCompanionNames(args.companions)
    const cast = isRetouch ? [] : await resolveCast(context)
    /*
     * 只有「你们几个的合照」这种整体请求，才把在场角色全拉进来。
     * 普通出图、修图都不塞角色：人物完全按用户原话和参考图来。
     */
    const wantsWholeGroup =
      !isRetouch &&
      Boolean(context?.isGroup) &&
      CAST_REQUEST_RE.test(sceneText)
    const namedCast = cast.filter(
      (member) => member.name !== '' && sceneText.includes(member.name),
    )
    // 点名的人优先，其次才是被点到名的角色
    const companionCast = await resolveNamedCast(companionNames, cast)
    const desired: CastMember[] = []
    const pushCast = (member: CastMember) => {
      if (!desired.some((item) => item.name === member.name)) desired.push(member)
    }
    companionCast.forEach(pushCast)
    namedCast.forEach(pushCast)
    if (wantsWholeGroup) {
      cast.forEach(pushCast)
    }
    const chosenCast = desired.slice(0, 3)
    const castReferences: Array<{
      type: 'character'
      image: string
      weight: number
      label: string
    }> = []
    const resolvedCast: CastMember[] = []
    for (const member of chosenCast) {
      try {
        castReferences.push({
          type: 'character',
          image: await prepareIconReference(attachUrl(member.avatar)),
          weight: 0.92,
          label: member.name,
        })
        resolvedCast.push(member)
      } catch {
        // 单个头像取不到就跳过，不影响其他角色
      }
    }
    const castBlock = buildIdentityPrompt(resolvedCast)
    const retouchBlock = isRetouch
      ? '【原图修改】只修改用户指定的部分，其余必须与原图一致：人物身份、五官、脸型、发型、肤色、体型、构图、背景和光线都不要变；不要重画成另一个人，不要美颜或改变年龄。'
      : ''
    const finalPrompt = [retouchBlock, castBlock, prompt]
      .filter(Boolean)
      .join('\n\n')
    // 修图时参考图只有原图一张；其余情况才是角色/同框人物
    const references = isRetouch
      ? [{ type: 'source' as const, image: sourceImage, weight: 0.95 }]
      : castReferences

    try {
      const response = await generateClientImage({
        prompt: finalPrompt,
        source: 'conversation',
        size,
        style: isRetouch
          ? 'none'
          : (context?.imageStrategy?.style ?? readGeneralStyle(args.style)),
        negative_prompt: String(args.negative_prompt ?? '').trim() || undefined,
        ...(images.length ? { images } : {}),
        ...(references.length ? { references } : {}),
        ...(args.model ? { model: String(args.model).trim() } : {}),
        ...(context?.agentId ? { agentId: context.agentId } : {}),
        ...(context?.conversationId ? { uuid: context.conversationId } : {}),
      })
      const imageUrl = String(response.data?.image_url ?? '').trim()
      if (response.status !== 200 || !imageUrl) {
        return fail({ ok: false, error: response.info || '图片生成失败' })
      }
      return fail(
        await attachLocalCopy(
          {
            ok: true,
            image_url: imageUrl,
            markdown: `![图片](${imageUrl})`,
            message:
              '图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。',
          },
          imageUrl,
        ),
      )
    } catch (error) {
      return fail({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  const requestedSize = String(args.size ?? '')
    .trim()
    .toLowerCase()
    .replace('×', 'x')
  const strategy = context?.imageStrategy
  if (strategy?.intent === 'image') {
    return fail({
      ok: false,
      error:
        '本轮策略是通用图片创作，请调用 generate_image，不要强制生成角色本人照片。',
    })
  }
  if (strategy?.intent === 'retouch') {
    return fail({
      ok: false,
      error:
        '本轮是修图：请调用 generate_image，它会以你的原图为底图只改指定部分；不要用 generate_selfie 重画成另一个人。',
    })
  }
  const strategySizeHint =
    strategy?.sizeHint && ALLOWED_SIZES.has(strategy.sizeHint)
      ? strategy.sizeHint
      : ''
  const effectiveSize = strategySizeHint || requestedSize || '1024x768'
  if (!ALLOWED_SIZES.has(effectiveSize)) {
    return fail({
      ok: false,
      error:
        '默认使用 4:3 横图 1024x768；只有用户明确指定时才使用 1:1 1024x1024、3:4 竖图 768x1024 或 16:9 1344x768',
    })
  }
  const scene =
    String(args.scene ?? '').trim() ||
    fallbackImagePrompt(context?.userText, 'selfie')
  const customPrompt = String(args.prompt ?? '').trim()
  const background = String(args.background ?? '').trim()
  const mood = String(args.mood ?? '').trim()
  // 模型没显式给 framing 时，从画面描述里兜底识别上身/半身取景。
  const modelFraming =
    readFraming(args.framing) ||
    (/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(`${scene} ${customPrompt}`)
      ? 'upper_body'
      : /特写|近景|脸部|面部/.test(`${scene} ${customPrompt}`)
        ? 'close_up'
        : '')
  // 取景由策略层决定；Agent 传的 framing 只在没有策略时兜底。
  const framing = strategy ? strategy.framing : modelFraming
  if (!scene && !customPrompt) {
    return fail({
      ok: false,
      error:
        '缺少 scene：请重新调用 generate_selfie，并在参数里填写 scene（动作、姿势、服装、情绪），' +
        '例如 scene="在图书馆窗边穿粉色针织开衫半身自拍，微微偏头害羞看镜头"，' +
        'background="安静的图书馆木质书架"、mood="午后柔光"可留空；' +
        '不要只传空参数，空参数调用等于这一轮没有出图。',
    })
  }

  const useUserImage =
    strategy?.useUserImage === true ||
    args.use_user_image === true ||
    args.use_user_image === "true"
  const userImage = useUserImage
    ? String(context?.userImages?.[0] ?? '').trim()
    : ''
  if (useUserImage && !userImage) {
    return fail({
      ok: false,
      error:
        '这一轮没有可用的用户参考图，请让用户重新发送衣服/参考图后再生成；不要去掉 use_user_image 重试成纯文字图',
    })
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
  // 用用户图做服装参考时必须有头像参考，否则参考图序号会和提示词对不上。
  if (userImage && !reference) {
    return fail({
      ok: false,
      error:
        '头像参考图准备失败，暂时无法把用户图作为服装参考生成；不要去掉 use_user_image 重试成纯文字图，先如实报错',
    })
  }

  // 半身/全身照额外给一张身材参考：优先用用户上传的全身参考图，
  // 没有时退回完整头像（不裁脸），不让模型只拿到一张脸后自己编九头身。
  const style = strategy?.style ?? readStyle(args.style)
  const body = effectiveBodyProfileFields(context?.agentId)
  // 严格体型模板只用于全身；自拍/换上半身用各自的策略模板。
  const strictBodyPrompt =
    `角色体型严格固定：身高 ${body.height}，头身比 ${body.headRatio}（头部不要过小），` +
    `体型${body.build}，${body.extra}，${body.waist}，${body.hips}，${body.bust}，${body.skin}。` +
    '绝对不要使用时装模特九头身或夸张长腿比例。'
  const bodyPrompt =
    framing === 'full_body'
      ? strictBodyPrompt
      : strategy?.intent === 'selfie'
        ? '自拍策略：近景/半身优先，脸部与五官优先，保持头部和肩颈比例自然；全身比例在这里不强制，不要为了比例拉长身体或缩小头。'
        : strategy?.intent === 'outfit'
          ? '换装策略：优先展示服装版型和上身效果，保持同一张脸、发型和体型；不要为了展示衣服拉长身体。'
          : ''
  const backgroundSource = `${scene} ${customPrompt} ${background}`
  const plainBackground = isPlainBackgroundRequest(backgroundSource)
  const backgroundPrompt = enhanceBackground(
    `${scene} ${customPrompt}`,
    background,
    context?.conversationId,
    framing || undefined,
    mood,
  )
  const savedBodyReference = loadBodyReference(context?.agentId)
  let bodyReference = ''
  if (reference && (framing === 'full_body' || framing === 'upper_body')) {
    bodyReference = savedBodyReference
    if (!bodyReference) {
      try {
        bodyReference = await prepareBodyReference(attachUrl(avatar))
      } catch {
        bodyReference = ''
      }
    }
  }

  /*
   * 同一画面里的其他人：用户可能说「和无限拍张自拍」「我们俩」。
   *
   * 只做一件事：能查到头像的人作为人物参考图发出去并做编号映射。
   * 查不到的人不特殊处理，画面内容完全按用户原话来。
   */
  const companionNames = readCompanionNames(args.companions)
  const selfCast = await resolveCast(context)
  const knownCompanions = await resolveNamedCast(companionNames, selfCast)
  // 参考图最多 4 张：本人脸 1 张，身材/服装各占 1 张时，其他人最多 2 位
  const companionSlots = Math.max(
    0,
    4 - 1 - (bodyReference ? 1 : 0) - (userImage ? 1 : 0),
  )
  const companionRefs: Array<{ name: string; image: string }> = []
  for (const member of knownCompanions.slice(0, companionSlots)) {
    try {
      companionRefs.push({
        name: member.name,
        image: await prepareIconReference(attachUrl(member.avatar)),
      })
    } catch {
      // 单个头像取不到就跳过，不影响本人出图
    }
  }
  // 参考图1 是本人，其他人从参考图2 开始编号
  const companionBlock = buildIdentityPrompt(
    companionRefs.map((member) => ({ name: member.name, avatar: '' })),
    2,
  )

  const prompt = [
    customPrompt || scene,
    backgroundPrompt,
    framing ? FRAMING_PROMPTS[framing] : '',
    // 策略指令和身体模板都在讲取景/比例：非全身时留一条就够，
    // 否则会出现「本轮是自拍：近景/半身优先…」+「自拍策略：近景/半身优先…」两段重复。
    framing === 'full_body' ? bodyPrompt : (strategy?.directive || bodyPrompt),
    bodyReference
      ? '如果有身材参考图：只提取参考图的身高、头身比、肩宽、腰胯和腿身比例，保持同一体型；不要复制参考图的面部、发型、服装、背景和姿势。'
      : '',
    userImage
      ? '如果有服装参考图：只提取服装的款式、颜色、材质、图案和版型，让角色穿上这套服装；不要复制参考图中的人物身份、面部、发型、背景和姿势。'
      : '',
    style === 'realistic'
      ? '真人写实照片：真实皮肤纹理与自然毛孔、真实衣物材质、自然光影和镜头景深，手机/相机实拍质感；参考头像如果是二次元/CG/3D，也要把同一个人转成真人实拍，不要保留插画或游戏建模质感。'
      : '',
    reference
      ? '如果有头像参考图：锁定同一张脸——发色、瞳色、发型、五官、肤色完全一致；只改变场景、姿势、服装和光线。' +
        (companionRefs.length > 0
          ? '这张脸只属于当前角色，画面中的其他人不得使用同一张脸。'
          : '')
      : '保持角色本身的外貌稳定：发色、瞳色、发型、五官、肤色和性别不改变，只改变场景、姿势、服装和光线。',
    companionBlock,
  ]
    .filter(Boolean)
    .join('\n\n')

  const requestedModel = String(args.model ?? '').trim()
  const negativePrompt = [
    framing === 'full_body'
      ? '头身比失调、头过小、头身比过大、身体过长、头部缩小、腿过长、身体拉长、九头身、超模比例、脚被裁切、脚出画、画面裁掉脚、脚踝以上截断、裤子拖地、驼背、双头身、比例失真'
      : framing === 'upper_body'
        ? '头肩比失调、脖子过长、身体拉长、过度修长'
        : '',
    style === 'realistic'
      ? '动漫、插画、二次元、3D渲染、CG、卡通、塑料皮肤、过度磨皮、绘画感、游戏建模、手办'
      : '',
    companionRefs.length > 0
      ? '多人共用同一张脸、所有人的脸完全相同、身份混淆'
      : '',
    plainBackground ? '' : BACKGROUND_NEGATIVE_PROMPT,
  ]
    .filter(Boolean)
    .join('，')

  try {
    // 结构化参考图：头像锁脸，身材锁比例，用户图只锁服装，避免互相“换脸/换身材”。
    const references = [
      ...(reference
        ? [{ type: 'face' as const, image: reference, weight: 0.95 }]
        : []),
      // 同框的其他人：本平台角色锁脸；外部人物不在此列，只靠提示词
      ...companionRefs.map((member) => ({
        type: 'character' as const,
        image: member.image,
        weight: 0.92,
        label: member.name,
      })),
      ...(bodyReference
        ? [{ type: 'body' as const, image: bodyReference, weight: 0.7 }]
        : []),
      ...(userImage
        ? [{ type: 'garment' as const, image: userImage, weight: 0.72 }]
        : []),
    ]
    const res = await generateClientImage({
      prompt,
      source: 'conversation',
      size: effectiveSize,
      style,
      ...(requestedModel ? { model: requestedModel } : {}),
      ...(negativePrompt ? { negative_prompt: negativePrompt } : {}),
      ...(references.length ? { references } : {}),
      ...(context?.agentId ? { agentId: context.agentId } : {}),
      ...(context?.conversationId ? { uuid: context.conversationId } : {}),
    })

    const imageUrl = String(res.data?.image_url ?? '').trim()
    if (res.status !== 200 || !imageUrl) {
      return fail({ ok: false, error: res.info || '图片生成失败' })
    }

    return fail(
      await attachLocalCopy(
        {
          ok: true,
          image_url: imageUrl,
          markdown: `![自拍](${imageUrl})`,
          message:
            '图片已生成。把 markdown 字段原样写进回复，图片就会显示在对话里。',
        },
        imageUrl,
      ),
    )
  } catch (error) {
    return fail({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
