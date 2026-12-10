/**
 * 外貌冲突处理（6 层提示词里的 Layer 1 与 Layer 6 的仲裁）。
 *
 * 出图提示词里一直写死一句「发色、瞳色、发型、五官、肤色完全一致」。
 * 用户说「换成黑色短发」时，这句话和用户的明确要求直接对撞：模型常常
 * 只改一半，或者干脆无视新要求继续画蓝发——这是人物不一致投诉的常见来源。
 *
 * 这里先把用户这一轮明确要改的外貌项挑出来，再生成一条分层的锁定语：
 * 用户点名的字段按新值走，其余字段继续锁死。优先级从高到低：
 *   本轮明确修改 > 编辑约束 > 角色固定设定 > 对话上下文 > 默认摄影风格
 */

export type IdentityField =
  | 'hairColor'
  | 'hairStyle'
  | 'eyeColor'
  | 'skin'
  | 'face'
  | 'age'
  | 'gender'

export interface IdentityOverride {
  field: IdentityField
  /** 用户给的新值原文，例如「黑色短发」「灰绿瞳」 */
  value: string
}

const FIELD_LABELS: Record<IdentityField, string> = {
  hairColor: '发色',
  hairStyle: '发型',
  eyeColor: '瞳色',
  skin: '肤色',
  face: '五官',
  age: '年龄感',
  gender: '性别',
}

const COLORS =
  '(?:黑|白|银|灰|金|黄|棕|栗|红|橙|粉|紫|蓝|绿|青|亚麻|奶茶|酒红|巧克力|樱花粉|雾霾蓝)'

/** 每一项：只有出现「改成/换成/染成/剪成」这类主动修改词才算覆盖 */
const OVERRIDE_RULES: Array<{ field: IdentityField; pattern: RegExp }> = [
  {
    field: 'hairColor',
    pattern: new RegExp(
      `(?:头发|发色)[^，。！？\\n]{0,6}?(?:染成|改成|换成|变成|改为)\\s*([^，。！？\\n]{1,10})|`
      + `(?:染成|换成|改成|变成)\\s*(${COLORS}色?)(?:的)?(?:头发|长发|短发|卷发|直发)|`
      + `(?:染成|换成|改成|变成)\\s*([^，。！？\\n]{1,6}?发)(?![型色])`,
      'u',
    ),
  },
  {
    field: 'hairStyle',
    pattern:
      /(?:发型|头发)[^，。！？\n]{0,6}?(?:剪成|改成|换成|变成|扎成|盘成)\s*([^，。！？\n]{1,10})|(?:剪成|换成|改成|扎成|盘成)\s*([^，。！？\n]{0,8}?(?:短发|长发|马尾|双马尾|丸子头|编发|刘海|卷发|直发|波波头|齐肩|盘发))/u,
  },
  {
    field: 'eyeColor',
    pattern:
      /(?:瞳色|眼睛|眼瞳|美瞳)[^，。！？\n]{0,6}?(?:变成|改成|换成|改为)\s*([^，。！？\n]{1,10})|(?:戴上|换成)\s*([^，。！？\n]{0,6}?(?:美瞳|瞳))|([^，。！？\n和与、及]{1,4}瞳)/u,
  },
  {
    field: 'skin',
    pattern:
      /(?:肤色|皮肤)[^，。！？\n]{0,6}?(?:变成|改成|晒成|换成|变)\s*([^，。！？\n]{1,8})/u,
  },
  {
    field: 'face',
    pattern:
      /(?:换个?脸|换张脸|换五官|五官换成|整成|长成)\s*([^，。！？\n]{0,10})/u,
  },
  {
    field: 'age',
    pattern:
      /(?:看起来|变得|变)?(?:更年轻|年轻一点|老一点|大一点|小一点|成熟一点|减龄)[^，。！？\n]{0,4}/u,
  },
  {
    field: 'gender',
    pattern: /(?:变成|换成|改造成)\s*(男生|女生|男人|女人|男孩子|女孩子)|性别(?:换成|改成)(?:男|女)/u,
  },
]

/** 用户本轮明确要改哪些外貌项。 */
export function detectIdentityOverrides(userText: unknown): IdentityOverride[] {
  const text = String(userText ?? '').trim()
  if (text === '') return []

  const found: IdentityOverride[] = []
  for (const rule of OVERRIDE_RULES) {
    const match = rule.pattern.exec(text)
    if (!match) continue
    const raw = match
      .slice(1)
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .join('')
    const value = normalizeValue(rule.field, raw)
    if (value === '') continue
    // 同一字段只取第一次命中，后面的不覆盖前面的
    if (found.some((item) => item.field === rule.field)) continue
    found.push({ field: rule.field, value })
  }

  return found
}

/** 值清洗：发色补「色」，「黑色短发」只留「短发」 */
function normalizeValue(field: IdentityField, value: string): string {
  let next = value.trim()
  if (next === '') return ''

  if (field === 'hairColor') {
    next = next.replace(/^(?:的|成|为)/, '')
    // 「黑」→「黑色」；「金发」→「金色」
    if (/^[黑白银灰金黄棕栗红橙粉紫蓝绿青]$/.test(next)) return `${next}色`
    if (/^[黑白银灰金黄棕栗红橙粉紫蓝绿青]发$/.test(next)) return `${next[0]}色`
    return next
  }

  if (field === 'hairStyle') {
    next = next.replace(new RegExp(`^${COLORS}色?`), '')
    return next.trim()
  }

  if (field === 'eyeColor') {
    return next.replace(/^(?:和|与|、|及|再|把|将|还|并且)+/, '').trim()
  }

  return next
}

/** 「黑色短发」这种描述本身既含发色又含发型，值要同时给两个字段用 */
function describe(override: IdentityOverride): string {
  const value = override.value
  const labels: string[] = []

  if (override.field === 'hairColor') {
    labels.push(`${value}`)
  } else if (override.field === 'hairStyle') {
    labels.push(value)
  } else {
    labels.push(value)
  }

  return `${FIELD_LABELS[override.field]}改为用户指定的「${labels.join('')}」`
}

export interface IdentityLockOptions {
  /** 本轮有没有头像/身份参考图 */
  hasReference: boolean
  /** 画面里还有没有别人（多人时禁止共用同一张脸） */
  hasCompanion: boolean
  /** 用户本轮原话 */
  userText: unknown
}

/**
 * 生成 Layer 1 + Layer 6 的锁定语。
 *
 * 没有覆盖时行为和以前一致；有覆盖时把「完全一致」改成「除这几项以外一致」，
 * 并把新值单独写出来，避免模型在两句相反的指令之间摇摆。
 */
export function identityLockText(options: IdentityLockOptions): string {
  const overrides = detectIdentityOverrides(options.userText)
  const companionRule = options.hasCompanion
    ? '这张脸只属于当前角色，画面中的其他人不得使用同一张脸。'
    : ''

  if (overrides.length === 0) {
    return options.hasReference
      ? '如果有头像参考图：锁定同一张脸——发色、瞳色、发型、五官、肤色完全一致；只改变场景、姿势、服装和光线。'
          + companionRule
      : '保持角色本身的外貌稳定：发色、瞳色、发型、五官、肤色和性别不改变，只改变场景、姿势、服装和光线。'
  }

  const changed = overrides.map(describe).join('；')
  const kept = (Object.keys(FIELD_LABELS) as IdentityField[])
    .filter((field) => !overrides.some((item) => item.field === field))
    .map((field) => FIELD_LABELS[field])
    .join('、')

  return (
    `外貌修改（优先级最高，覆盖头像与历史设定）：${changed}。`
    + `其余外貌项（${kept}）必须与${options.hasReference ? '头像参考图' : '角色原有设定'}保持一致。`
    + '不要只改一半，也不要在改过的项目上保留旧值。'
    + companionRule
  )
}

/** 用户没要求改的部分，负向词里不能出现，否则等于自己否定新要求 */
export function identityNegative(hasCompanion: boolean): string {
  return [
    hasCompanion ? '多人共用同一张脸、所有人的脸完全相同、身份混淆' : '',
  ]
    .filter(Boolean)
    .join('，')
}
