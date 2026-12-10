/**
 * 图片策略层（只做决策，不生成图片）。
 *
 * 负责识别用户这一轮要的是：通用图片 / 自拍 / 全身照 / 换装 / 修图，
 * 并选定对应工具、取景、模板、体型约束、是否使用用户图、画风。
 * 通用图片走 generate_image；角色本人照片走 generate_selfie。
 *
 * 决策模型是图片意图的主策略，本地规则负责首字前和模型不可用时的兜底。
 */

export type ImageIntent = 'image' | 'selfie' | 'full_body' | 'outfit' | 'retouch'

export type ImageFraming = 'close_up' | 'upper_body' | 'full_body'

export type ImageFocus = 'content' | 'face' | 'outfit' | 'body' | 'preserve'

export type ImageStyle =
  | 'realistic'
  | 'anime'
  | 'oil'
  | 'watercolor'
  | 'pixel'
  | '3d'
  | 'none'

export interface ImageStrategy {
  /** 策略层判定的本轮类型 */
  intent: ImageIntent
  /** 建议取景，工具会按它锁定 framing */
  framing: ImageFraming
  /** 本轮优先保证什么 */
  focus: ImageFocus
  /** 是否套用严格全身比例模板 */
  bodyStrict: boolean
  /** 是否把用户最近发送的图作为服装参考 */
  useUserImage: boolean
  /** 本轮画风 */
  style: ImageStyle
  /** 用户明确要求的比例（Agent 未传 size 时兜底） */
  sizeHint?: string
  /** 该由哪个工具执行；修图当前没有生成工具，留空 */
  tool: 'generate_image' | 'generate_selfie' | null
  /** 给 Agent 的执行指令（只描述怎么做，不替它写完整 prompt） */
  directive: string
}

const RETOUCH_RE =
  /修图|修一下|修片|p图|P图|p掉|P掉|去掉|消除|擦除|换背景|调色|滤镜|瘦脸|磨皮|修掉|精修/i
const OUTFIT_RE =
  /换衣|换装|换一件|换一套|换条|换身|换一身|试穿|这身|这件|这条|这套|上衣|裤子|裙子|外套|毛衣|t恤|T恤|衬衫|穿搭|搭配|上身|服装|衣服/i
const FULL_BODY_RE = /全身|全身照|身高|站姿|腿长|长腿|整体比例/i
/**
 * 姿势类关键词：坐、蹲、跪、趴、躺这些姿势必须全身入镜。
 *
 * 半身取景（default upper_body）只画到腰部以上，坐姿/蹲姿的腿部动作整个
 * 被裁掉，用户看到的就只是"坐着的样子"甚至完全看不出姿势——「鸭子坐」
 * 之所以出不来，根因就在取景被默认成了 upper_body。
 */
export const POSE_FULL_BODY_RE =
  /鸭子坐|w字坐|W字坐|盘腿|盘坐|坐姿|坐着|坐在地|坐在地板上|坐在地上|坐在椅|跪坐|跪姿|跪着|蹲姿|蹲着|蹲下|蹲在地|半蹲|趴着|趴姿|趴在地|躺姿|躺着|躺在床上|躺在沙发|抱膝|屈膝|翘腿|二郎腿|抱着膝盖/i
const SELFIE_RE =
  /自拍|自拍照|爆照|爆个照|爆张照|爆一张照|全身照|半身照|拍张(?:照|照片)?|拍一张(?:照|照片)?|发张(?:你的)?(?:照|照片)|发一张(?:你的)?(?:照|照片)|再发一张|再来一张(?:你的)?(?:照|照片)|再拍一张|你的(?:照片|样子|长相)|看看你|你长什么样|让我看看你|(?:脸部|面部).{0,4}(?:近景|特写)|头肩照/i
const CLOSE_UP_RE = /特写|近景|脸部|脸|头肩/i

/**
 * 用户要领素材库里的「现成图片」。
 *
 * 「挑一个发我」「选一个喜欢的发给我」「衣柜里的那件发我」这类请求，
 * 要的是素材库那张参考图本身，不是重新生成一张照片。识别出来后：
 * - 策略层不再下发图片策略（服务端就不会强推 generate_selfie）
 * - 工具执行层拒绝生成，引导模型改用 browse_wardrobe 取图
 */
const WANTS_LIBRARY_IMAGE_RE =
  /(?:选|挑|找|拿)(?:一个|一件|一套|一条|个|件|套|条)?(?:你)?(?:自己)?(?:喜欢|中意|合适)?的?[^。！？\n]{0,12}?(?:发给|发我|给我|发一下|发过来|传给我)|(?:素材库|衣柜)[^。！？\n]{0,16}?(?:发|给|挑|选)|把?[^。！？\n]{0,10}(?:那件|这件|一套)[^。！？\n]{0,8}?(?:发我|发给我|给我看看)/i
/** 明确要「穿上/看效果/拍照片」时不算要素材库现成图。 */
const WANTS_WEARING_RE =
  /自拍|拍张|拍一张|拍个|照片|穿上|换装|试穿|上身效果|看看这身|换上|穿它|穿这件|穿着给我看|效果/i

/** 这一轮是不是在「要素材库里的现成图片」 */
export function wantsLibraryImage(text: string): boolean {
  const value = String(text ?? '').trim()
  if (!value) return false
  if (WANTS_WEARING_RE.test(value)) return false
  return WANTS_LIBRARY_IMAGE_RE.test(value)
}

/**
 * 通用出图意图。
 *
 * 用户很少说「生成一张图片」，更多是「帮我画个猫」「来一张赛博朋克街景」
 * 「我想要一张卧室的图」。以前只认「画+量词」和「生成……图片」，
 * 换个说法就整轮不出图。这里把常见说法都收进来。
 *
 * 图片类名词单独抽成一段：「的图」算，「表格」「地图」不算。
 */
const IMAGE_NOUNS =
  '(?:图片|图像|照片|摄影|插画|原画|海报|壁纸|封面|图标|logo|角色图|场景图|'
  + '产品图|视觉图|漫画|分镜|画面|风景|街景|头像|立绘|示意图|(?:的|张|幅)图(?![案表书]))'

const GENERIC_IMAGE_RE = new RegExp(
  [
    // 画 / 绘制 + 量词
    '(?:画|绘制|描画)(?:一|个|张|幅|只|位)[^，。！？\\n]{0,80}',
    // 画个 / 画张 / 画出 / 帮我画
    '画(?:个|张|出|下)[^，。！？\\n]{0,60}',
    '(?:帮我|替我|给我|麻烦你|能不能|可以)画[^，。！？\\n]{0,60}',
    // 生成 / 制作 / 设计 / 做 / 来 / 输出 …… + 图片类名词
    '(?:生成|制作|设计|做|来|输出|整|弄|搞)(?:一|个|张|幅|套)?[^，。！？\\n]{0,40}' + IMAGE_NOUNS,
    // 帮我 / 给我 + 出图动词 + 图片类名词（「帮我做一张表格」不算）
    '(?:帮我|替我|麻烦你|给我)(?:生成|做一张|做一个|设计|整|弄|搞)[^，。！？\\n]{0,30}' + IMAGE_NOUNS,
    // 想要 / 想看 …… + 图片类名词
    '(?:想要|想看|我需要|要一张|来一张)[^，。！？\\n]{0,20}' + IMAGE_NOUNS,
    // 画成 / 转成某种风格（风格转换）
    '画成[^，。！？\\n]{0,12}(?:风格|风|的样子|样子|版)',
    '(?:转成|变成)[^，。！？\\n]{0,8}(?:风格|画风)',
    // 名词 + 生成
    '(?:图片|图像|插画|海报|壁纸|封面|图标|logo)生成',
    '文生图|出图|作图|做图|合照|合影|合拍|集体照',
  ].join('|'),
  'i',
)

/** 图片追问：改比例、重试、重拍、调整，不重复说“自拍/照片”也要继承图片意图 */
const FOLLOW_UP_RE =
  /比例|尺寸|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|1\s*[:：比]\s*1|横|竖|再试|重试|再来|重新|换一张|不是这张|调整|重拍/i

const NEGATED_IMAGE_TERM_RE =
  /(?:不要|别用|别做|避免|不是|非|无需|不用)\s*(?:1\s*[:：比]\s*1|4\s*[:：比]\s*3|3\s*[:：比]\s*4|16\s*[:：比]\s*9|动漫|二次元|油画|水彩|像素|3d|建模|模型风|修图|修片|p图|换装|换衣|试穿|全身照?|自拍|照片)/gi

function stripNegatedImageTerms(text: string): string {
  return text.replace(NEGATED_IMAGE_TERM_RE, ' ')
}

const ALLOWED_SIZE_HINTS = new Set([
  '1024x1024',
  '1024x768',
  '768x1024',
  '1344x768',
])

function parseSizeHint(text: string): string | undefined {
  if (/16\s*[:：比]\s*9/.test(text)) return '1344x768'
  if (/1\s*[:：比]\s*1/.test(text)) return '1024x1024'
  if (/4\s*[:：比]\s*3/.test(text)) return '1024x768'
  if (/3\s*[:：比]\s*4/.test(text)) return '768x1024'
  return undefined
}

const IMAGE_STYLES: ImageStyle[] = [
  'realistic',
  'anime',
  'oil',
  'watercolor',
  'pixel',
  '3d',
  'none',
]

export function isImageStyle(value: unknown): value is ImageStyle {
  const raw = String(value ?? '').trim()
  return (IMAGE_STYLES as string[]).includes(raw)
}

function detectStyle(text: string): ImageStyle {
  if (/动漫|二次元|anime/i.test(text)) return 'anime'
  if (/油画/.test(text)) return 'oil'
  if (/水彩/.test(text)) return 'watercolor'
  if (/像素|pixel/i.test(text)) return 'pixel'
  if (/3d|3D|建模|模型风/.test(text)) return '3d'
  return 'realistic'
}

function detectExplicitStyle(text: string): ImageStyle | null {
  if (/动漫|二次元|anime/i.test(text)) return 'anime'
  if (/油画/.test(text)) return 'oil'
  if (/水彩/.test(text)) return 'watercolor'
  if (/像素|pixel/i.test(text)) return 'pixel'
  if (/3d|3D|建模|模型风/.test(text)) return '3d'
  return null
}

function detectSelfieFraming(text: string): ImageFraming {
  if (/半身|上身|腰部以上|胸部以上|胸以上|头肩/.test(text)) {
    return 'upper_body'
  }
  return CLOSE_UP_RE.test(text) ? 'close_up' : 'upper_body'
}

/**
 * 通用图默认比例。
 *
 * 以前一律 3:4 竖图，结果「来一张城市街道」被塞进竖图，左右全裁掉。
 * 按题材给一个更贴合的默认，用户明确说了比例就以用户为准。
 */
function guessImageSizeHint(text: string): string {
  if (/风景|全景|城市|街道|街景|建筑|山脉|高山|山上|海边|大海|湖泊|湖面|日落|天空|桌面|壁纸|横幅|横版/i.test(text)) {
    return '1344x768'
  }
  if (/产品|商品|logo|图标|头像|包装|香水|球鞋|手表|美食|食物|菜|餐|咖啡|蛋糕|甜品|插画封面/i.test(text)) {
    return '1024x1024'
  }
  if (/多人|合照|合影|两个人|三个人|房间|室内|客厅|卧室|家具|沙发/i.test(text)) {
    return '1024x768'
  }
  return '768x1024'
}

/** 由类型 + 画风构造完整策略，本地规则和 决策模型 校正共用 */
function makeStrategy(
  intent: ImageIntent,
  style: ImageStyle,
  hasUserImage: boolean,
  framing?: ImageFraming,
  sizeHint?: string,
): ImageStrategy {
  if (intent === 'retouch') {
    return {
      intent,
      framing: 'upper_body',
      focus: 'preserve',
      bodyStrict: false,
      useUserImage: false,
      style,
      tool: 'generate_image',
      directive:
        '本轮是在原图上修改：只改用户点名的那一处，其余（人物身份、五官、发型、体型、构图）保持不变；' +
        '用户没点名的地方不要动，不要整体重画。',
    }
  }

  if (intent === 'image') {
    return {
      intent,
      framing: 'upper_body',
      focus: 'content',
      bodyStrict: false,
      useUserImage: hasUserImage,
      style,
      sizeHint: sizeHint ?? '768x1024',
      tool: 'generate_image',
      directive:
        '本轮是通用图片生成：严格按用户要画的主体、场景、构图、文字和风格生成，不要自动把主体替换成角色本人，也不要强制套用自拍或人物照片模板。',
    }
  }

  if (intent === 'outfit') {
    const outfitFraming = framing ?? 'upper_body'
    return {
      intent,
      framing: outfitFraming,
      focus: 'outfit',
      bodyStrict: outfitFraming === 'full_body',
      useUserImage: hasUserImage,
      style,
      sizeHint: sizeHint ?? '768x1024',
      tool: 'generate_selfie',
      directive:
        '本轮是换装：服装优先，用户图只作服装参考；默认半身展示上身，用户明确说全身时才用全身构图；保持同一张脸、发型和体型。',
    }
  }

  if (intent === 'full_body') {
    return {
      intent,
      framing: 'full_body',
      focus: 'body',
      bodyStrict: true,
      useUserImage: false,
      style,
      sizeHint: sizeHint ?? '768x1024',
      tool: 'generate_selfie',
      directive:
        '本轮是全身照：全身完整入镜，人物占画面约75-80%，头顶和脚下留自然留白；严格按体型模板，脚要完整，禁止九头身和夸张长腿。',
    }
  }

  return {
    intent: 'selfie',
    framing: framing === 'close_up' ? 'close_up' : 'upper_body',
    focus: 'face',
    bodyStrict: false,
    useUserImage: false,
    style,
    sizeHint: sizeHint ?? '768x1024',
    tool: 'generate_selfie',
    directive:
      '本轮是自拍：近景/半身优先，脸部优先，保持头部与五官比例自然；全身比例在这里不强制，不要为了头身比拉长身体或缩小头。',
  }
}

/**
 * 判定本轮图片策略。
 * 返回 null 表示这一轮不应该出图（不给 Agent 下发图片工具）。
 */
export function resolveImageStrategy(
  text: string,
  hasUserImage: boolean,
): ImageStrategy | null {
  const raw = String(text ?? '').trim()
  if (!raw) return null
  // 要素材库里的现成图：本轮不出图，交给素材库工具取图发出去。
  if (wantsLibraryImage(raw)) return null
  const intentText = stripNegatedImageTerms(raw)
  const style = detectStyle(intentText)
  const sizeHint = parseSizeHint(intentText)

  if (RETOUCH_RE.test(intentText)) {
    return makeStrategy('retouch', style, hasUserImage)
  }

  const wantsSelfie = SELFIE_RE.test(intentText)
  const wantsFull = FULL_BODY_RE.test(intentText)
  // 坐/蹲/跪/趴等姿势必须全身入镜，否则取景会把姿势整个裁掉
  const wantsPoseFull = POSE_FULL_BODY_RE.test(intentText)
  const wantsGeneric = GENERIC_IMAGE_RE.test(intentText)

  /*
   * 「画一件蓝色衬衫」「生成一套西装」是在要图，不是在换装。
   * 以前衣服类词先命中换装，结果给用户画了一张穿着它的人像。
   * 有明确出图说法、又没有自拍/照片说法时，按通用图片走。
   */
  const outfitButWantsPicture = wantsGeneric && !wantsSelfie && !wantsFull

  if (OUTFIT_RE.test(intentText) && !outfitButWantsPicture) {
    return makeStrategy(
      'outfit',
      style,
      hasUserImage,
      wantsFull || wantsPoseFull ? 'full_body' : 'upper_body',
      sizeHint,
    )
  }

  if (wantsFull && wantsSelfie) {
    return makeStrategy('full_body', style, hasUserImage, undefined, sizeHint)
  }

  if (wantsSelfie) {
    // 姿势优先：鸭子坐/盘腿/蹲这类姿势直接走全身策略，
    // makeStrategy('selfie') 会把 framing 收敛成 upper_body。
    return makeStrategy(
      wantsPoseFull ? 'full_body' : 'selfie',
      style,
      hasUserImage,
      wantsPoseFull ? 'full_body' : detectSelfieFraming(intentText),
      sizeHint,
    )
  }

  if (GENERIC_IMAGE_RE.test(intentText)) {
    return makeStrategy(
      'image',
      detectExplicitStyle(intentText) ?? 'none',
      hasUserImage,
      undefined,
      sizeHint ?? guessImageSizeHint(intentText),
    )
  }

  return null
}

/**
 * 多轮连续编辑。
 *
 * 「保持人物不变，把背景换成海边」「光线亮一点」「衣服换成灰色卫衣」这类
 * 单点修改，上一轮已经出过图，用户不会重新描述整个画面。以前这些话既不命中
 * 换装也不命中追问，模型只能回一段文字，用户得把整段需求重说一遍。
 *
 * 命中条件：上一轮出过图 + 这一轮是简短修改指令。
 */
const EDIT_VERBS_RE =
  /换成|改成|换个|改为|调亮|调暗|亮一点|暗一点|更亮|更暗|清晰一点|更清晰|再清晰|模糊一点|虚化一点|去掉|删掉|拿掉|加个|再加|改一下|修一下|换个角度|换个背景|换个表情/u

/** 比例/尺寸/张数类追问不是画面修改，交给 follow-up 处理 */
const SIZE_OR_RATIO_RE =
  /比例|尺寸|竖图|横图|方形|张数|再来一版|再生成|重新生成|1\s*[:：比]\s*1|3\s*[:：比]\s*4|4\s*[:：比]\s*3|9\s*[:：比]\s*16|16\s*[:：比]\s*9/u

export function resolveImageEdit(
  text: string,
  lastIntent: string | undefined,
  hasUserImage: boolean,
): ImageStrategy | null {
  const raw = String(text ?? '').trim()
  if (raw === '' || raw.length > 80) return null
  if (SIZE_OR_RATIO_RE.test(raw)) return null
  if (!EDIT_VERBS_RE.test(raw)) return null
  // 上一轮没有出过图，就没有可编辑的底图，当普通聊天处理
  if (String(lastIntent ?? '').trim() === '') return null

  return makeStrategy('retouch', detectStyle(raw), hasUserImage)
}

/**
 * 图片追问策略：上一轮是图片，用户这轮只说「要4:3」「再试试」「不是这张」时，
 * 继承上一轮的取景/尺寸，继续下发 generate_selfie。
 */
export function resolveImageFollowUp(
  text: string,
  lastIntent: string | undefined,
  lastFraming: string | undefined,
  lastSize: string | undefined,
  hasUserImage: boolean,
): ImageStrategy | null {
  const raw = String(text ?? '').trim()
  if (!raw || !FOLLOW_UP_RE.test(raw)) return null
  const intentText = stripNegatedImageTerms(raw)
  const framing: ImageFraming =
    lastFraming === 'full_body'
      ? 'full_body'
      : lastFraming === 'close_up'
        ? 'close_up'
        : 'upper_body'
  const intent: ImageIntent = framing === 'full_body' ? 'full_body' : 'selfie'
  const style = detectStyle(intentText)
  const lastAllowed =
    lastSize && ALLOWED_SIZE_HINTS.has(lastSize) ? lastSize : undefined
  const sizeHint = parseSizeHint(intentText) ?? lastAllowed
  if (lastIntent === 'image') {
    return makeStrategy(
      'image',
      detectExplicitStyle(intentText) ?? 'none',
      hasUserImage,
      undefined,
      sizeHint,
    )
  }

  return makeStrategy(intent, style, hasUserImage, framing, sizeHint)
}

/**
 * 决策模型校正：允许把本地未识别的通用图片请求补成 image 策略。
 * - 决策模型说 none/未知：保留本地策略。
 * - 决策模型给出有效意图：以模型意图和画风为准。
 */
export function refineImageStrategy(
  local: ImageStrategy | null,
  remoteIntent: string,
  remoteStyle: string,
  hasUserImage: boolean,
): ImageStrategy | null {
  // 本地没下发图片工具（null 或修图）时，决策模型 不能中途把工具加回来。
  const intent = String(remoteIntent ?? '').trim()
  if (intent === '' || intent === 'none') return local

  const style = isImageStyle(remoteStyle)
    ? remoteStyle
    : (local?.style ?? 'none')

  if (intent === 'image') {
    return makeStrategy(
      'image',
      style,
      hasUserImage,
      undefined,
      local?.sizeHint,
    )
  }
  if (intent === 'retouch') {
    return makeStrategy('retouch', style, hasUserImage)
  }
  if (intent === 'full_body') {
    return makeStrategy(
      'full_body',
      style,
      hasUserImage,
      undefined,
      local?.sizeHint,
    )
  }
  if (intent === 'selfie') {
    // 本地已因姿势（坐/蹲/跪/趴）判成全身时，决策模型说 selfie 也不能把
    // 取景收敛回 upper_body，否则姿势又被裁掉一半。
    if (local?.framing === 'full_body') {
      return makeStrategy(
        'full_body',
        style,
        hasUserImage,
        undefined,
        local?.sizeHint,
      )
    }
    return makeStrategy(
      'selfie',
      style,
      hasUserImage,
      local?.intent === 'selfie' && local?.framing === 'close_up'
        ? 'close_up'
        : 'upper_body',
      local?.sizeHint,
    )
  }
  if (intent === 'outfit') {
    const wantsFull =
      local?.intent === 'full_body' ||
      (local?.intent === 'outfit' && local?.framing === 'full_body')
    return makeStrategy(
      'outfit',
      style,
      hasUserImage,
      wantsFull ? 'full_body' : 'upper_body',
      local?.sizeHint,
    )
  }

  return local
}

/** 交给后端、让主模型看到的策略摘要 */
export function formatImageStrategy(strategy: ImageStrategy): string {
  return [
    `intent=${strategy.intent}`,
    `framing=${strategy.framing}`,
    `focus=${strategy.focus}`,
    `bodyStrict=${strategy.bodyStrict ? 'true' : 'false'}`,
    `useUserImage=${strategy.useUserImage ? 'true' : 'false'}`,
    `style=${strategy.style}`,
    `sizeHint=${strategy.sizeHint ?? ''}`,
    `tool=${strategy.tool ?? 'none'}`,
    `directive=${strategy.directive}`,
  ].join('；')
}
