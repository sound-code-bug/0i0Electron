/**
 * 出图任务流水线（四层）。
 *
 * 以前意图判定、字段拼装、外貌冲突、原话兜底散在 image-strategy / image-tools /
 * identity-override 三个文件里，各自拿正则猜语义。正则猜不了否定、歧义和上下文，
 * 猜错就直接画错。
 *
 * 现在拆成四层，正则只负责第一层：
 *
 *   Layer 1  关键词识别   词典/正则，抽明确属性、数量、否定项。快、可解释。
 *   Layer 2  语义理解     对话模型（DeepSeek）填结构化参数，处理歧义、上下文、
 *                         「别那么亮」这类程度要求。输出即工具参数。
 *   Layer 3  冲突处理     判断哪些修改生效、哪些必须保留。优先级：
 *                         本轮明确修改 > 编辑约束 > 角色设定 > 上下文 > 默认风格。
 *   Layer 4  结构化任务   统一成 ImageTask，交给 Prompt Builder。
 *
 * Prompt Builder 按六层顺序拼：身份 → 场景 → 动作 → 构图 → 摄影 → 约束 → 用户原话。
 */

import { detectIdentityOverrides, type IdentityField } from './identity-override'
import type { ImageStyle } from './image-strategy'

export interface ImageAttributes {
  hairColor?: string
  hairStyle?: string
  eyeColor?: string
  skin?: string
  face?: string
  age?: string
  gender?: string
}

export interface ImageTask {
  /** create = 新图；edit = 在原图上改 */
  mode: 'create' | 'edit'
  subject: string
  count: string
  action: string
  scene: string
  wardrobe: string
  props: string
  composition: string
  textInImage: string
  style: ImageStyle
  /** 用户明确要改的外貌项（Layer 1 命中，优先级最高） */
  attributes: ImageAttributes
  /** 必须保持不变的项 */
  preserve: string[]
  /** 明确不要出现的项 */
  avoid: string[]
  /** 编辑范围，例如「背景」「服装」 */
  editScope: string
}

/** 模型填的结构化参数（Layer 2 的产物，就是工具调用参数） */
export interface ModelImageArgs {
  subject?: unknown
  action?: unknown
  scene?: unknown
  wardrobe?: unknown
  props?: unknown
  lighting?: unknown
  text_in_image?: unknown
  count?: unknown
  preserve?: unknown
  avoid?: unknown
  edit_scope?: unknown
  style?: unknown
}

/** Layer 1：关键词识别，只抽能确定的 */
export interface KeywordFacts {
  attributes: ImageAttributes
  count: string
  avoid: string[]
  /** 用户提到但要保持不变的项，例如「发型不要变」 */
  preserve: string[]
}

const FIELD_ALIASES: Record<IdentityField, keyof ImageAttributes> = {
  hairColor: 'hairColor',
  hairStyle: 'hairStyle',
  eyeColor: 'eyeColor',
  skin: 'skin',
  face: 'face',
  age: 'age',
  gender: 'gender',
}

const ATTRIBUTE_LABELS: Record<keyof ImageAttributes, string> = {
  hairColor: '发色',
  hairStyle: '发型',
  eyeColor: '瞳色',
  skin: '肤色',
  face: '五官',
  age: '年龄感',
  gender: '性别',
}

/** 需要保护的身份项，冲突时默认锁死，除非用户点名要改 */
const DEFAULT_PRESERVE = ['面部五官', '发型', '发色', '瞳色', '肤色', '体型']

const PRESERVE_HINT_RE =
  /(?:不要|别|不用|不能)(?:改变|改|动|变)(?:我的|她的|他的|角色)?(面部|脸|五官|发型|头发|发色|瞳色|眼睛|肤色|体型|身材|姿势|动作|服装|衣服|背景|构图)/gu

const AVOID_HINT_RE =
  /(?:不要|别|避免|不能有|不想要|不出现)\s*([^，。！？\n]{1,14})/gu

/** Layer 1：从用户原话里抽能确定的事实 */
export function extractKeywords(userText: unknown): KeywordFacts {
  const text = String(userText ?? '').replace(/\s+/g, ' ').trim()
  if (text === '') {
    return { attributes: {}, count: '', avoid: [], preserve: [] }
  }

  const attributes: ImageAttributes = {}
  for (const override of detectIdentityOverrides(text)) {
    attributes[FIELD_ALIASES[override.field]] = override.value
  }

  const preserve: string[] = []
  for (const match of text.matchAll(PRESERVE_HINT_RE)) {
    const label = String(match[1] ?? '').trim()
    if (label !== '' && !preserve.includes(label)) preserve.push(label)
  }

  const avoid: string[] = []
  for (const match of text.matchAll(AVOID_HINT_RE)) {
    const value = String(match[1] ?? '').trim()
    // 「不要改变发型」属于保留项，不是禁止内容
    if (value === '' || /^(?:改变|改|动|变)/u.test(value)) continue
    if (!avoid.includes(value)) avoid.push(value)
  }

  return { attributes, count: extractCount(text), avoid, preserve }
}

const NUMERALS: Record<string, string> = {
  一: '1', 二: '2', 两: '2', 三: '3', 四: '4', 五: '5',
  六: '6', 七: '7', 八: '8', 九: '9', 十: '10',
}

/** 数量：「三只猫」「一杯咖啡」「三个人的合影」 */
export function extractCount(text: string): string {
  const noun = '(?:人|位|女生|男生|女孩|男孩|孩子|朋友|猫|狗|宠物|杯子|瓶子|花|车|椅子|书|蛋糕|咖啡|奶茶|水|酒|玫瑰)'
  const pattern = new RegExp(
    `([一二两三四五六七八九十]|\\d{1,2})\\s*`
    + `(?:个|只|位|条|杯|朵|把|张|支|根|束|片)?\\s*`
    + `([^，。！？\\s\\d一二两三四五六七八九十]{0,3}?${noun})`,
    'g',
  )

  const found: string[] = []
  for (const match of text.matchAll(pattern)) {
    const count = NUMERALS[match[1]] ?? match[1]
    const label = (match[2] ?? '').trim()
    if (count === '' || label === '') continue
    // 「一个人的房间」是定语；「三个人的合影」是主体
    const rest = text.slice((match.index ?? 0) + match[0].length)
    if (rest.startsWith('的') && !/^的(?:合影|合照|照片|自拍|全家福|群像|画面|图)/u.test(rest)) {
      continue
    }
    found.push(`${count} 个${label}`)
  }

  return Array.from(new Set(found)).join('、')
}

function readText(value: unknown): string {
  return String(value ?? '').trim()
}

function readList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => readText(item)).filter(Boolean)
  }
  const text = readText(value)
  return text === '' ? [] : text.split(/[，,、;；]/u).map((item) => item.trim()).filter(Boolean)
}

/**
 * Layer 3：冲突处理。
 *
 * 三份输入：Layer 1 的关键词、Layer 2 的结构化参数、策略层的取景/画风。
 * 用户这一轮明确要改的字段永远压过「保持不变」清单——否则两句相反的指令
 * 同时进提示词，模型只会改一半。
 */
export function resolveTask(input: {
  userText?: unknown
  args?: ModelImageArgs
  framing?: string
  style?: ImageStyle
  size?: string
  mode?: 'create' | 'edit'
  hasReference?: boolean
}): ImageTask {
  const userText = input.userText
  const args = input.args ?? {}
  const facts = extractKeywords(userText)
  const attributes = facts.attributes

  const preserve = new Set<string>(readList(args.preserve))
  for (const item of facts.preserve) preserve.add(item)
  /*
   * 只有画面里真有这个角色（有人物参考、用户点名，或在改外貌）时，
   * 才锁「面部五官、发色、瞳色…」。一张卧室照片不该被套上这些。
   */
  const subjectText = readText(args.subject)
  /*
   * 只有画面里真有这个角色（带人物参考，或在改外貌）时，才锁
   * 「面部五官、发色、瞳色…」。一张卧室照片、一个路人的插画都不该被套上这些。
   */
  const involvesPerson =
    Boolean(input.hasReference) || Object.keys(attributes).length > 0
  if (involvesPerson) {
    for (const item of DEFAULT_PRESERVE) preserve.add(item)
  }

  // 用户要改的字段从保留清单里拿掉，避免「改为黑色」和「发色不变」同时出现
  const overriddenLabels = new Set(
    Object.keys(attributes).map((key) => ATTRIBUTE_LABELS[key as keyof ImageAttributes]),
  )
  for (const label of overriddenLabels) {
    for (const item of Array.from(preserve)) {
      if (item.includes(label) || label.includes(item)) preserve.delete(item)
    }
  }

  const mode: 'create' | 'edit' = input.mode ?? 'create'
  const avoid = new Set<string>(readList(args.avoid))
  for (const item of facts.avoid) avoid.add(item)

  /*
   * 数量去重：「一个女生」抽出的「1 个女生」和主体「女生」重复，
   * 拼起来会变成「1 个女生 女生」。
   */
  const count = (readText(args.count) || facts.count)
    .split('、')
    .filter((segment) => {
      const label = segment.replace(/^\d+\s*个?/u, '').trim()
      return label !== '' && !subjectText.includes(label)
    })
    .join('、')

  return {
    mode,
    subject: subjectText,
    count,
    action: readText(args.action),
    scene: readText(args.scene),
    wardrobe: readText(args.wardrobe),
    props: readText(args.props),
    composition: compositionFor(input.framing, mode),
    textInImage: readText(args.text_in_image),
    style: input.style ?? 'realistic',
    attributes,
    preserve: Array.from(preserve),
    avoid: Array.from(avoid),
    editScope: readText(args.edit_scope),
  }
}

function compositionFor(framing: string | undefined, mode: 'create' | 'edit'): string {
  if (mode === 'edit') return ''
  if (framing === 'full_body') {
    return '全身取景，头顶到鞋底完整入镜，镜头平视，人物占画面高度约 75-80%'
  }
  if (framing === 'close_up') {
    return '近景头肩取景，突出面部、表情与领口细节'
  }
  if (framing === 'upper_body') {
    return '半身取景，画面到腰部以上，头肩比例自然，脖子不过长'
  }
  return ''
}

/** 身份层（Layer 1 提示词层）：有修改就写修改；有角色参考才写锁定；都没有就不写 */
export function identityLayer(task: ImageTask, hasReference: boolean): string {
  const entries = Object.entries(task.attributes) as Array<[keyof ImageAttributes, string]>
  if (entries.length === 0) {
    // 画面里没有角色参考时，不要硬套「角色外貌」——那是画别的东西
    return hasReference ? '外貌锁定：发色、瞳色、发型、五官、肤色与参考图完全一致。' : ''
  }

  const changed = entries
    .map(([field, value]) => `${ATTRIBUTE_LABELS[field]}改为「${value}」`)
    .join('；')

  return (
    `外貌修改（优先级最高，覆盖头像与历史设定）：${changed}。`
    + '其余外貌项必须与参考设定一致，不要只改一半，也不要在改过的项目上保留旧值。'
  )
}

/**
 * Layer 4 的出口：把 ImageTask 拼成最终提示词（六层顺序）与负面词。
 */
export function composePrompt(task: ImageTask, options: {
  hasReference: boolean
  /** 用户本轮原话，最后兜底 */
  userText?: unknown
  /** 编辑模式下的底图约束 */
  editBlock?: string
  /** 参考图编号映射（群像/人物参考） */
  identityExtra?: string
  /** 模型给的整段提示词，作为核心内容 */
  corePrompt?: string
}): { prompt: string; negative: string } {
  const lines: string[] = []

  const identity = identityLayer(task, options.hasReference)
  if (identity !== '') lines.push(identity)
  if (options.identityExtra) lines.push(options.identityExtra)
  if (options.corePrompt) lines.push(`核心内容：${options.corePrompt}`)

  // 「合影」「照片」「画面」这类泛指词不进主体段，否则会拼成「3 个人 合影」
  const genericSubjectRe = /^(?:合影|合照|照片|自拍|画面|图片|图像|图|场景|角色本人|角色|本人|她|他)$/u
  const subjectText = genericSubjectRe.test(task.subject) ? '' : task.subject
  const subject = [task.count, subjectText].filter(Boolean).join(' ')
  if (subject !== '') lines.push(`主体：${subject}`)
  if (task.action !== '') lines.push(`动作与姿势：${task.action}`)
  if (task.scene !== '') lines.push(`场景：${task.scene}`)
  if (task.wardrobe !== '') lines.push(`服装与造型：${task.wardrobe}`)
  if (task.props !== '') lines.push(`道具：${task.props}`)
  if (task.composition !== '') lines.push(`构图：${task.composition}`)
  if (task.textInImage !== '') {
    lines.push(`画面内文字：${task.textInImage}（逐字照写，不改字不造字）`)
  }

  // 编辑约束排在保留项之前：先说明「只改哪一处」，再说「哪些不能动」
  if (options.editBlock) lines.push(options.editBlock)
  if (task.editScope !== '') lines.push(`本次只修改：${task.editScope}；其余保持原样。`)
  if (task.preserve.length > 0) {
    lines.push(`必须保持不变：${task.preserve.join('、')}。`)
  }

  const quote = quoteLayer(options.userText)
  if (quote !== '') lines.push(quote)

  const negative = [
    task.avoid.length > 0 ? task.avoid.join('、') : '',
    // 只有真的带了角色参考，才谈「和参考不一致」
    options.hasReference && task.mode !== 'edit' ? '与参考设定不一致的脸、五官变形' : '',
  ]
    .filter(Boolean)
    .join('，')

  return { prompt: lines.filter((line) => line.trim() !== '').join('\n'), negative }
}

/** 用户原话兜底段：清洗口令和寒暄，长文本保留首尾 */
export function quoteLayer(userText: unknown): string {
  let text = String(userText ?? '').replace(/\s+/g, ' ').trim()
  text = text
    .replace(/^(?:哈+|嗯+|呃+|哦+|啊+|对了|然后呢|另外|谢谢|好的|行|ok|OK)[，,。！!～~\s]*/u, '')
    .trim()
  if (text.length < 4) return ''
  if (
    /^(?:看看你|让我看看你|你长什么样|发(?:张|一张)(?:你的)?(?:照|照片|自拍)|再发(?:一张|张)?|来一张|拍张照|自拍(?:一张)?|爆个照|看看这身)[。！!？?～~\s]*$/u.test(
      text,
    )
  ) {
    return ''
  }
  if (text.length > 900) {
    text = `${text.slice(0, 600)}……${text.slice(-260)}`
  }

  return (
    `【用户原话】${text}\n`
    + '原话里的每一项明确要求（主体、数量、颜色、材质、位置、朝向、动作、画面内的文字）'
    + '都必须逐项落实，不得省略、合并或替换成相近的内容。'
    + '以「不要/别/不用」开头的部分是禁止内容，必须排除在画面之外。'
    + '比例、尺寸、张数这类参数不是画面内容，不要画进图里。'
  )
}

