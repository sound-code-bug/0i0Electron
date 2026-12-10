
import type { ToolResultPayload } from '@/services/api/client-chat'
import { getConversationOutfitText, saveConversationOutfit } from '@/services/conversation-outfit'
import { POSE_FULL_BODY_RE, wantsLibraryImage, type ImageStrategy } from '@/services/image-strategy'
import { identityLockText, identityNegative } from '@/services/identity-override'
import { composePrompt, quoteLayer, resolveTask } from '@/services/image-task'
import { generateClientImage, getAgentInfo, type ImageReference } from '@/services/api/client-chat'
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
  classifyReferenceImage,
  prepareBodyReference,
  prepareIconReference,
  urlToDataUrl,
} from '@/utils/image-reference'

/**
 * 出图工具。
 *
 * 角色想「发一张自己的照片」时用它：样貌固定来自头像（保脸参考图），
 * 只改变场景/姿势/服装/光线。返回 markdown 图片语法，
 * 模型把它写进回复，图片就会出现在对话气泡里。
 */

/**
 * 出图失败时的文案：内容审核拒绝要把英文原文换成可执行的重试指引。
 *
 * grok 这类模型会返回 `imagine:content-moderated`，原文给模型没有任何
 * 操作价值，它只能原样念给用户（「图片模型请求失败：HTTP 400 …」）。
 * 这里把「怎么改才能过审」写清楚，模型就会自己换一套服装重试。
 */
function imageFailureHint(info: string): string {
  const text = String(info ?? "").trim()
  if (/content[-_ ]?moderat|content moderation|审核|违规|inappropriate|sensitive/i.test(text)) {
    return (
      "图片被内容审核拒绝（本次未扣积分）。不要原样重试，也不要把英文错误原文或 HTTP 状态码念给用户。" +
      "改写后再调用一次：把内衣、睡衣、泳装、吊带袜这类描述换成日常外穿的服装" +
      "（衬衫、针织衫、外套、长裙、裤装），用衣物完整遮住上身和腿部，" +
      "去掉强调身体曲线、暴露、亲密接触的措辞，场景与取景保持不变。" +
      "最多重试 2 次；两次都不过审就如实说明「这身过不了图片审核，换个衣服或构图」，不要编造生成成功。"
    )
  }
  return text || "图片生成失败"
}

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
              '取景。用户说「上身效果」「半身」「看看这身」时用 upper_body；「全身」用 full_body；脸部特写用 close_up。' +
              '重要：姿势涉及坐姿、蹲、跪、趴、躺（例如「鸭子坐」「盘腿坐」「蹲着」）时必须用 full_body，' +
              '因为这些姿势的腿和身体动作要完整入镜，半身取景会把姿势裁掉，用户看不到。不传则自动判断',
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
              '默认 3:4 竖图 768x1024。只有画面主体明显更适合方形或横图时才改：1:1 用 1024x1024、4:3 用 1024x768、16:9 用 1344x768；用户明确指定比例时以用户为准。',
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
        '如果画面里有坐姿、蹲、跪、趴、躺这类姿势，prompt 里必须写明「全身完整入镜」，' +
        '否则模型容易只画上半身，姿势动作看不出来。' +
        '生成的图片会另存到客户端安装目录 images/YYYYMMDD/，结果里的 local_path 是本地文件路径；' +
        '之后需要再看这张图（例如用户让你基于它继续改、或确认画成了什么样），用 desktop_read_file 读 local_path 即可看到图片本身。',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description:
              '完整、具体的图片提示词。用户提到的每一项细节都要写进来，不要压缩成一句概括。' +
              '同时把能拆开的要素填进下面的 subject / action / scene 等字段，工具会按固定顺序拼装；' +
              '用户原话会自动附在最后兜底，所以不必为了简洁删细节。',
          },
          subject: {
            type: 'string',
            description: '画面主体：是谁/是什么、几个、外观特征（颜色、材质、年龄、品种）。用户点名的人或物一个都不能少。',
          },
          action: {
            type: 'string',
            description: '主体在做什么、什么姿势、朝向哪边、视线看哪里。',
          },
          scene: {
            type: 'string',
            description: '地点、时间、天气、前景/中景/背景里必须出现的陈设。',
          },
          wardrobe: {
            type: 'string',
            description: '服装与配饰的颜色、款式、材质；没有人物或无指定时留空。',
          },
          props: {
            type: 'string',
            description: '画面里的关键道具，含数量、颜色、材质、拿在谁手上。',
          },
          lighting: {
            type: 'string',
            description: '光线方向、色温、明暗关系。用户没说时留空，由工具按场景自动补。',
          },
          text_in_image: {
            type: 'string',
            description: '画面里要出现的文字（招牌、海报标题、字幕）。逐字照抄用户给的原文，不要翻译、不要补字。',
          },
          count: {
            type: 'string',
            description: '画面里主体或关键物的数量，例如「3 个猫」「1 杯咖啡」。用户说了数字就照填，没说留空。',
          },
          preserve: {
            type: 'array',
            items: { type: 'string' },
            description:
              '这次必须保持不变的东西，例如 ["面部","发型","服装","姿势","背景"]。' +
              '用户说「保持人物不变」「脸不要改」「背景不要动」时逐项填进来。',
          },
          avoid: {
            type: 'array',
            items: { type: 'string' },
            description: '用户明确不要出现的东西，例如 ["棚拍感","塑料皮肤","多余的手指"]。只填用户真的说不要的。',
          },
          edit_scope: {
            type: 'string',
            description: '在原有图片上修改时，本次只改哪一处，例如「背景」「服装颜色」「光线明暗」。新建图片时留空。',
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
            description:
              '默认 3:4 竖图 768x1024。画面主体明显更适合方形或横图时可自行选 1024x1024（1:1）、1024x768（4:3）、1344x768（16:9）；用户明确指定比例时以用户为准。',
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
        // prompt 不再是必填：可以改用结构化字段，工具会拼装；两者都空时执行层报错。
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

/**
 * 给本轮用户附图定用途。
 *
 * - 素材库挑的图带 wardrobeType，直接从对应维度透传；
 * - 直接粘贴的图带 `other`，按画面特征粗判（线稿=姿势，白底单品=服装）；
 * - source（修图底图）不参与参考图列表，由调用方单独处理。
 */
async function resolveUserImageRoles(
  refs?: Array<{ type: string; image: string }>,
): Promise<Array<{ type: string; image: string }>> {
  /*
   * 素材库的维度全部透传。之前 face / character / body 在这里被直接丢掉，
   * 用户在素材库里挑了「面部 / 人物 / 身材」，界面上有缩略图，出图时却无声消失。
   * 现在只忽略 source（修图底图，不能当参考图），这三类由调用方决定优先级：
   * 自拍里 face 会顶替头像参考，character / body 按维度参与参考图列表。
   */
  const ignored = new Set(['source'])
  const supported = new Set([
    'action',
    'garment',
    'scene',
    'hair',
    'expression',
    'props',
    'lighting',
    'furniture',
    'face',
    'character',
    'body',
  ])
  const result: Array<{ type: string; image: string }> = []
  const seen = new Set<string>()
  for (const ref of refs ?? []) {
    const image = String(ref?.image ?? '').trim()
    if (!image) continue
    let type = String(ref?.type ?? '').toLowerCase()
    if (!supported.has(type)) {
      if (ignored.has(type)) continue
      type = await classifyReferenceImage(image)
    }
    if (!supported.has(type) || seen.has(type)) continue
    seen.add(type)
    result.push({ type, image })
  }
  return result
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
  /** 同一批用户附图 + 各自用途：姿势(action)/服装(garment)/其它 */
  userImageRefs?: Array<{ type: string; image: string }>
  /** 对话历史里出现过的素材库参考图（姿势/服装/场景等），按维度归类 */
  historyImages?: Array<{ type: string; url: string }>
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
 * 用户本轮是否在指代对话里出现过的图（素材库的姿势/衣服等）。
 *
 * 只有明确指代（「这个姿势」「那件衣服」「你挑的那套」）时才把历史素材图
 * 作为参考图，否则普通自拍会被历史姿势/服装污染。
 */
const REFERS_HISTORY_RE =
  /这个?姿势|那个?姿势|这姿势|那姿势|摆这个|摆那个|这个?动作|那个?动作|这身|那身|那件|这件|那套|这套|这条|穿这|穿那|刚才那张|上面那张|这张图|那张图|素材库里那|素材库那件|你选的|你挑的|挑的那/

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
  /*
   * 用户要领素材库里的现成图片（「挑一个发我」「选你喜欢的发给我」）时，
   * 直接拒绝重新生成：模型手里有 browse_wardrobe，取素材图才是对的做法。
   * 这里返回明确指引而不是静默失败，模型下一步会改用正确的工具。
   */
  if (
    (call.name === 'generate_selfie' || call.name === 'generate_image') &&
    wantsLibraryImage(String(context?.userText ?? ''))
  ) {
    return fail({
      ok: false,
      error:
        '用户这一轮要的是素材库里那件东西的现成图片，不是新生成的照片。' +
        '请调用 browse_wardrobe（可传 keyword 搜索、type 限定维度、offset 翻页）找到对应素材，' +
        '再把它的 id 传给 browse_wardrobe 取图，并把返回的 markdown 原样写进回复正文。' +
        '不要生成新图。',
    })
  }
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
    const rawPrompt = String(args.prompt ?? '').trim()
    const hasStructuredArgs =
      String(args.subject ?? '').trim() !== '' ||
      String(args.action ?? '').trim() !== '' ||
      String(args.scene ?? '').trim() !== ''
    if (rawPrompt === '' && !hasStructuredArgs && !isRetouch) {
      return fail({
        ok: false,
        error:
          '缺少画面描述：prompt 或 subject/action/scene 至少填一项。' +
          '把用户原话里的主体、数量、动作、地点、道具、画面文字都写清楚，不要用空参数调用。',
      })
    }
    const requestedSize = String(args.size ?? '')
      .trim()
      .toLowerCase()
      .replace('×', 'x')
    /*
     * 模型填了 size 就听模型的：它看过用户原话和画面主体，比策略层的默认值更清楚
     * 该用方形还是横图。只有模型没填时才落到策略建议，最后兜底 3:4 竖图。
     */
    let size =
      requestedSize ||
      (context?.imageStrategy?.sizeHint &&
      ALLOWED_SIZES.has(context.imageStrategy.sizeHint)
        ? context.imageStrategy.sizeHint
        : '768x1024')
    if (!ALLOWED_SIZES.has(size)) {
      return fail({
        ok: false,
        error:
          '默认使用 3:4 竖图 768x1024；只有画面更适合方形/横图，或用户明确指定时才使用 1024x1024、1024x768、1344x768',
      })
    }
    let sourceImage = isRetouch
      ? String(context?.userImages?.[0] ?? '').trim()
      : ''
    /*
     * 「把刚才那张改成…」「上一张的头发换成短发」：本轮没有附图，
     * 底图在对话历史里。以前这里直接报「请先把图片发给我」，
     * 用户明明刚看过那张图。现在退回历史里最近一张 AI 生成图。
     */
    if (isRetouch && sourceImage === '') {
      const recent = (context?.historyImages ?? []).find(
        (ref) => ref.type === 'generated' && ref.url !== '',
      )
      if (recent) {
        try {
          sourceImage = await urlToDataUrl(attachUrl(recent.url))
        } catch {
          sourceImage = ''
        }
      }
    }
    if (isRetouch && sourceImage === '') {
      return fail({
        ok: false,
        error:
          '这轮要改的是原图，但我这边没有收到你的图片，对话里也没找到可用的上一张；' +
            '请把要修改的图片发给我，不要凭空重画一张。',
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
    /*
     * 通用创作也吃素材库的维度：用户选了「动作/场景/道具」再让画一张图，
     * 这些参考之前被整个丢掉，只剩一张没有说明的裸图。
     * 这里把维度转成 references（后端按类型拼专用约束），
     * 并从裸图里剔除已带维度的图，避免同一张图发两遍。
     */
    const typedRefs = isRetouch
      ? []
      : await resolveUserImageRoles(context?.userImageRefs)
    const dimensionRefs = typedRefs
      .filter((ref) => ref.type !== 'source')
      .map((ref) => ({
        type: ref.type as ImageReference['type'],
        image: ref.image,
        weight: 0.75,
      }))
    const dimensionImages = new Set(dimensionRefs.map((ref) => ref.image))
    const images = useUserImage
      ? (context?.userImages ?? [])
          .filter((image) => image && !dimensionImages.has(image))
          .slice(0, 4)
      : []

    /*
     * 群像保脸：把每个角色的头像作为参考图，并在提示词里做「参考图N=角色名」映射。
     *
     * 之前这里完全不发角色参考图（只有可选的用户服装图），人物长相实际是模型
     * 现编的：四人合照出来四个人谁也不像，原因就在这里，不是提示词写得不够细。
     */
    const sceneText = [
      rawPrompt,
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

    /*
     * 四层流水线：关键词（正则）→ 模型给的结构化参数 → 冲突处理 → 任务对象，
     * 最后由 composePrompt 按「身份 / 主体 / 动作 / 场景 / 服装 / 道具 / 构图 /
     * 文字 / 编辑约束 / 保留项 / 用户原话」的顺序拼成提示词。
     */
    const task = resolveTask({
      userText: context?.userText,
      args,
      mode: isRetouch ? 'edit' : 'create',
      framing: context?.imageStrategy?.framing,
      style: isRetouch
        ? 'none'
        : (context?.imageStrategy?.style ?? readGeneralStyle(args.style)),
      hasReference: castReferences.length > 0,
    })
    const composed = composePrompt(task, {
      hasReference: castReferences.length > 0,
      userText: context?.userText,
      editBlock: retouchBlock,
      identityExtra: castBlock,
      corePrompt: rawPrompt,
    })
    const finalPrompt = composed.prompt
    const composedNegative = [String(args.negative_prompt ?? '').trim(), composed.negative]
      .filter(Boolean)
      .join('，')
    // 修图时参考图只有原图一张；其余情况才是角色/同框人物
    const references = isRetouch
      ? [{ type: 'source' as const, image: sourceImage, weight: 0.95 }]
      : [...castReferences, ...dimensionRefs].slice(0, 6)

    try {
      const response = await generateClientImage({
        prompt: finalPrompt,
        source: 'conversation',
        size,
        style: task.style,
        negative_prompt: composedNegative || undefined,
        ...(images.length ? { images } : {}),
        ...(references.length ? { references } : {}),
        ...(args.model ? { model: String(args.model).trim() } : {}),
        ...(context?.agentId ? { agentId: context.agentId } : {}),
        ...(context?.conversationId ? { uuid: context.conversationId } : {}),
      })
      const imageUrl = String(response.data?.image_url ?? '').trim()
      if (response.status !== 200 || !imageUrl) {
        return fail({ ok: false, error: imageFailureHint(response.info || '') })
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
  // 模型显式指定的尺寸优先，其次策略建议，最后兜底 3:4 竖图
  const effectiveSize = requestedSize || strategySizeHint || '768x1024'
  if (!ALLOWED_SIZES.has(effectiveSize)) {
    return fail({
      ok: false,
      error:
        '默认使用 3:4 竖图 768x1024；只有画面更适合方形/横图，或用户明确指定时才使用 1024x1024、1024x768、1344x768',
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
  /*
   * 姿势兜底：scene 里明确写了坐/蹲/跪/趴这类姿势时，必须全身入镜。
   * 策略层和模型都可能把它判成上级取景（半身只画到腰部以上），
   * 姿势的腿部动作会被整个裁掉——这是「鸭子坐」出不来姿势的直接原因。
   */
  const poseNeedsFullBody = POSE_FULL_BODY_RE.test(`${scene} ${customPrompt}`)
  // 取景由策略层决定；Agent 传的 framing 只在没有策略时兜底。
  const framing = poseNeedsFullBody
    ? 'full_body'
    : strategy
      ? strategy.framing
      : modelFraming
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
  /*
   * 本轮附图按用途拆开。用户常常一次发好几张：本人的样子、衣服单品、
   * 姿势线稿、取景照片。旧逻辑只取第一张当「服装参考」，姿势图根本没进
   * 参考图列表，动作只能靠文字描述 → 出来的姿势和参考图对不上。
   *
   * 维度来源：素材库挑的图自带 wardrobeType；直接粘贴的由画面特征粗判
   * （白底线稿 → action，白底单品 → garment）。判不出来的不参与，
   * 宁可不用，也不要把一张人脸当成衣服发过去。
   */
  const typedRefs = await resolveUserImageRoles(context?.userImageRefs)
  const actionRef = typedRefs.find((ref) => ref.type === "action")
  const garmentRef = typedRefs.find((ref) => ref.type === "garment")
  const sceneRef = typedRefs.find((ref) => ref.type === "scene")
  // 素材库里的面部 / 人物 / 身材：用户主动选的优先于头像与默认身材参考
  const faceRef = typedRefs.find((ref) => ref.type === "face")
  const characterRef = typedRefs.find((ref) => ref.type === "character")
  const bodyRef = typedRefs.find((ref) => ref.type === "body")
  const actionImage = actionRef?.image ?? ""
  /*
   * 有明确服装图就用它；没有时退回「策略层判定要用用户图」的老路径。
   * 但唯一那张不能是任何已经识别出维度的图（姿势线稿、场景、发型……）：
   * 把线稿或场景图当衣服发过去，模型会把白色背景或环境带进画面。
   */
  const recognizedImages = new Set(typedRefs.map((ref) => ref.image))
  const firstUserImage = String(context?.userImages?.[0] ?? "").trim()
  const userImage =
    garmentRef?.image ??
    (useUserImage &&
    firstUserImage !== "" &&
    !recognizedImages.has(firstUserImage) &&
    firstUserImage !== actionImage
      ? firstUserImage
      : "")
  if (useUserImage && !userImage && !(context?.userImages ?? []).length) {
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

  /*
   * 历史参考图：用户说「穿那件衣服、摆这个姿势」时，衣服图和姿势图是之前
   * 通过素材库发在对话里的，不在本轮 userImages 里。这里取出来转成参考图，
   * 否则模型只能凭文字描述，鸭子坐会画成站姿、衣服颜色款式也会跑偏。
   *
   * 但只在用户本轮明确指代时才用：否则只要历史里出现过姿势图，
   * 之后每张普通自拍都会被套上那个姿势，反而画错。
   */
  const refersHistory = REFERS_HISTORY_RE.test(String(context?.userText ?? ''))
  const historyRefs = refersHistory ? context?.historyImages ?? [] : []
  const actionHistoryUrl = historyRefs.find((ref) => ref.type === 'action')?.url ?? ''
  const garmentHistoryUrl = historyRefs.find((ref) => ref.type === 'garment')?.url ?? ''
  // 本轮附了姿势图就以本轮为准，历史姿势图不再覆盖
  let actionHistoryImage = ''
  if (actionHistoryUrl && !actionImage) {
    try {
      actionHistoryImage = await urlToDataUrl(attachUrl(actionHistoryUrl))
    } catch {
      actionHistoryImage = ''
    }
  }
  // 本轮用户自己发了服装参考图时优先用用户的，不再叠加历史服装图
  let garmentHistoryImage = ''
  if (garmentHistoryUrl && !userImage) {
    try {
      garmentHistoryImage = await urlToDataUrl(attachUrl(garmentHistoryUrl))
    } catch {
      garmentHistoryImage = ''
    }
  }
  const poseImage = actionImage || actionHistoryImage

  /*
   * 面部参考：素材库里挑了「面部」就用它，用户主动指定的长相优先于角色头像。
   * 没挑时才回到头像，保证默认情况下面部和人设一致。
   */
  let reference = ''
  if (faceRef?.image) {
    reference = faceRef.image
  } else {
    try {
      reference = await prepareIconReference(attachUrl(avatar))
    } catch {
      reference = ''
    }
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
    // 素材库选了「身材」时优先用它，其次才是本地保存的体型参考
    bodyReference = bodyRef?.image ?? savedBodyReference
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
  // 参考图上限按后端 MAX_REFERENCE_IMAGES = 6 算（原来按 4 算，同框的人少分到两个名额）。
  // 本人脸固定 1 张，人物设定/身材/服装/姿势/场景/其它维度各占位，剩下才给同框的人。
  const otherDimensionCount = typedRefs.filter(
    (ref) =>
      !['action', 'garment', 'scene', 'face', 'body', 'character'].includes(
        ref.type,
      ),
  ).length
  const companionSlots = Math.max(
    0,
    6 -
      1 -
      (characterRef ? 1 : 0) -
      (bodyReference ? 1 : 0) -
      (userImage ? 1 : 0) -
      (poseImage ? 1 : 0) -
      (sceneRef ? 1 : 0) -
      otherDimensionCount,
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

  /*
   * 有姿势参考图时，取景要服从姿势，而不是把动作裁掉。
   * 旧写法在 poseImage 下仍套用「画面到腰部以上」的模板：参考图是全身前倾、
   * 叉腿、双臂前伸时，腿和前倾幅度全被裁出画面，姿势自然「不像」。
   * 现在改为按姿势需要选景，close_up 的「只留头肩」也不再适用。
   */
  let framingPrompt = ''
  if (poseImage) {
    framingPrompt =
      framing === 'full_body'
        ? FRAMING_PROMPTS.full_body
        : '取景以完整呈现参考图的动作为准：动作只涉及上半身时用半身（画面到腰部以上）；' +
          '动作涉及腿部、重心或前倾幅度时改用全身，保证动作的关键部位都在画面里。' +
          '重点展示上身服装、版型和整体搭配，保持头像里的头肩比例，脖子不过长，人物穿着完整，不裸露。'
  } else if (framing) {
    framingPrompt = FRAMING_PROMPTS[framing]
  }

  /*
   * 当前穿着：换装/自拍之后这套衣服要延续下去。
   * 以前只有当轮 prompt 记得衣服，下一轮模型只能凭记忆猜，于是会出现
   * 图里穿护士裙、嘴上说女仆装这种前后不一致。
   */
  const storedOutfit = getConversationOutfitText(context?.conversationId)
  const isOutfitTurn = strategy?.intent === 'outfit'
  const savingOutfit = isOutfitTurn || Boolean(garmentRef)
  const keepOutfitBlock =
    !savingOutfit && storedOutfit
      ? `【沿用当前穿着】角色此刻穿着：${storedOutfit}。本轮没有要求换装，必须保持这套衣服，不要换成别的。`
      : ''
  const basePrompt = [
    keepOutfitBlock,
    customPrompt || scene,
    backgroundPrompt,
    framingPrompt,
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
    // Layer 1 + Layer 6：外貌锁定，用户明确要改的字段优先于头像和历史设定
    identityLockText({
      hasReference: Boolean(reference),
      hasCompanion: companionRefs.length > 0,
      userText: context?.userText,
    }),
    poseImage
      ? '如果有姿势参考图：必须逐点复现参考图的人体姿势——手臂抬起的高度与张开方向、手掌与手指姿势、头部倾角、上身朝向、腿部位置和重心。' +
        '不要改成比耶、剪刀手、叉腰、站直等其它动作，也不要只保留「手在脸旁」这类近似姿势。' +
        '取景必须能完整展示这个姿势（必要时用腰部以上或全身），不要把动作的关键部位裁出画面。' +
        '文字描述里的动作如果和参考图不一致，以参考图为准（除非用户明确说要换动作）。' +
        '参考图如果是线稿，只取姿势骨架，不要把线稿画风、白色背景带进画面。'
      : '',
    sceneRef
      ? '如果有场景参考图：只提取地点类型、建筑/环境结构、天色与季节感，让画面发生在同一场景；不要复制参考图里的人物、构图和文字。'
      : '',
    garmentHistoryImage
      ? '如果有服装参考图：只提取这套衣服的款式、颜色、材质、图案和版型，让角色穿上它；不要复制参考图里的人物长相、发型和背景。'
      : '',
    companionBlock,
  ]
    .filter(Boolean)
    .join('\n\n')
  // 原话兜底：模型常把「红毛衣、左手拿咖啡、桌上有蓝色马克杯」压成「喝咖啡」
  const prompt = [basePrompt, quoteLayer(context?.userText)]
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
    identityNegative(companionRefs.length > 0),
    poseImage
      ? '姿势偏离参考图、动作被简化、手臂放下、改成比耶、改成剪刀手、改成叉腰、站直、动作被裁切'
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
      // 素材库里选的人物设定图：用户主动指定了另一个形象
      ...(characterRef
        ? [{ type: 'character' as const, image: characterRef.image, weight: 0.85 }]
        : []),
      ...(bodyReference
        ? [{ type: 'body' as const, image: bodyReference, weight: 0.7 }]
        : []),
      ...(userImage
        ? [{ type: 'garment' as const, image: userImage, weight: 0.78 }]
        : []),
      // 本轮附的姿势图（或历史姿势图）：锁住身体动作，不参与换脸/换衣服。
      // 权重给得比服装高：姿势一旦被模型「意会」成别的动作，用户一眼就看出来。
      ...(poseImage
        ? [{ type: 'action' as const, image: poseImage, weight: 0.9 }]
        : []),
      ...(sceneRef
        ? [{ type: 'scene' as const, image: sceneRef.image, weight: 0.6 }]
        : []),
      // 素材库里的其它维度（发型/表情/道具/光影/家具）按各自类型发出去：
      // 后端为每种类型都写了独立约束，比塞进通用参考图准确得多。
      // face / body / character 已经单独处理过，这里排除，避免同一张图发两遍。
      ...typedRefs
        .filter(
          (ref) =>
            !['action', 'garment', 'scene', 'face', 'body', 'character'].includes(
              ref.type,
            ),
        )
        .map((ref) => ({
          type: ref.type as ImageReference['type'],
          image: ref.image,
          weight: 0.7,
        })),
      // 对话历史里的服装素材图（本轮没有用户服装图时才用）
      ...(garmentHistoryImage
        ? [{ type: 'garment' as const, image: garmentHistoryImage, weight: 0.75 }]
        : []),
    ].slice(0, 6)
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
      return fail({ ok: false, error: imageFailureHint(res.info || '') })
    }

    /*
     * 本轮换了衣服（或用户给了服装参考图）：把「现在穿什么」记到会话上，
     * 下一轮对话与生图都以它为准，不再靠模型记忆。
     */
    if (savingOutfit) {
      const outfitText = String(customPrompt || scene || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300)
      void saveConversationOutfit(context?.conversationId, {
        description: outfitText,
        image_url: imageUrl,
        source: 'generate_selfie',
      })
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



