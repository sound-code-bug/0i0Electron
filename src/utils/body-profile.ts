/**
 * 角色体型设定（本地、按 agent 隔离）。
 *
 * 头像/封面往往只有胸像，出全身照时模型没有身高、腿长、头身比依据。
 * 这里用结构化字段描述体型；generate_selfie 与系统提示会拼成细致的约束。
 * 用户也可以额外上传一张全身参考图作为 body 参考。
 */

export interface BodyProfile {
  /** 身高，如「172cm」 */
  height: string
  /** 体型风格，如「苗条」「娇小」「健美」 */
  build: string
  /** 头身比，如「7.5」 */
  headRatio: string
  /** 胸围/罩杯或上身描述，如「胸部中等、B-C」 */
  bust: string
  /** 腰腹，如「腰细、小腹平坦」 */
  waist: string
  /** 臀腿，如「臀线圆润、腿长笔直」 */
  hips: string
  /** 肤色，如「白皙偏冷」 */
  skin: string
  /** 其他补充，如「锁骨明显、肩线纤细」 */
  extra: string
}

export type BodyProfileField = keyof BodyProfile

const EMPTY_PROFILE: BodyProfile = {
  height: '',
  build: '',
  headRatio: '',
  bust: '',
  waist: '',
  hips: '',
  skin: '',
  extra: '',
}

/** 未单独设置时的默认体型（全身照比例基准） */
export const DEFAULT_BODY_PROFILE: BodyProfile = {
  height: '172cm',
  build: '苗条匀称',
  headRatio: '7.5',
  bust: '胸部适中、曲线自然',
  waist: '腰身纤细、小腹平坦',
  hips: '臀线自然圆润，腿长比例正常（不要过度拉长）',
  skin: '肤色白皙',
  extra: '肩宽适中、锁骨清晰',
}

/** 字段中文标签（编辑面板用） */
export const BODY_FIELD_LABELS: Record<BodyProfileField, string> = {
  height: '身高',
  build: '体型',
  headRatio: '头身比',
  bust: '胸部',
  waist: '腰腹',
  hips: '臀腿',
  skin: '肤色',
  extra: '补充',
}

/** 每个字段的输入占位（取自默认值，方便用户照着填） */
export const BODY_FIELD_PLACEHOLDERS: Record<BodyProfileField, string> = {
  height: '172cm',
  build: '苗条匀称 / 娇小 / 健美 / 微肉',
  headRatio: '7.5',
  bust: '胸部适中、曲线自然',
  waist: '腰身纤细、小腹平坦',
  hips: '臀线自然圆润，腿长比例正常',
  skin: '肤色白皙',
  extra: '肩宽适中、锁骨清晰',
}

export const BODY_PROFILE_FIELDS: BodyProfileField[] = [
  'height',
  'build',
  'headRatio',
  'bust',
  'waist',
  'hips',
  'skin',
  'extra',
]

const STRUCT_PREFIX = '0i0:dialogue:body:struct:'
const TEXT_PREFIX = '0i0:dialogue:body:text:'
const IMAGE_PREFIX = '0i0:dialogue:body:image:'

/** 单张参考图（data URL）上限：400KB，避免 localStorage 被一张图写爆 */
export const MAX_BODY_REFERENCE_BYTES = 400 * 1024

/** data URL 的 base64 长度换算成字节数（含前缀的保守上界） */
function dataUrlBytes(dataUrl: string): number {
  return Math.ceil(dataUrl.length * 0.75)
}

function storageKey(prefix: string, agentId?: number): string {
  const id = Number.isFinite(Number(agentId)) ? Math.trunc(Number(agentId)) : 0
  return `${prefix}${id}`
}

function sanitize(raw: Partial<BodyProfile> | null | undefined): BodyProfile {
  const next: BodyProfile = { ...EMPTY_PROFILE }
  if (raw && typeof raw === 'object') {
    for (const field of BODY_PROFILE_FIELDS) {
      const value = (raw as Record<string, unknown>)[field]
      if (typeof value === 'string') next[field] = value.trim().slice(0, 120)
    }
  }
  return next
}

function isEmptyProfile(profile: BodyProfile): boolean {
  return BODY_PROFILE_FIELDS.every((field) => !profile[field])
}

/** 读取用户为该 agent 保存的结构化体型（可能为空对象） */
export function loadBodyProfileFields(agentId?: number): BodyProfile {
  try {
    const structRaw = window.localStorage.getItem(storageKey(STRUCT_PREFIX, agentId))
    if (structRaw) {
      return sanitize(JSON.parse(structRaw) as Partial<BodyProfile>)
    }
    // 兼容旧版单行文本：迁移到 extra 字段，不丢数据。
    const legacy = window.localStorage.getItem(storageKey(TEXT_PREFIX, agentId))
    if (legacy && legacy.trim()) {
      return sanitize({ extra: legacy.trim() })
    }
  } catch {
    /* 存储不可用时按空处理 */
  }
  return { ...EMPTY_PROFILE }
}

export function saveBodyProfileFields(
  agentId: number | undefined,
  profile: BodyProfile,
): void {
  try {
    const key = storageKey(STRUCT_PREFIX, agentId)
    const clean = sanitize(profile)
    if (isEmptyProfile(clean)) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, JSON.stringify(clean))
    }
    // 旧版单行键不再使用，清理掉避免迁移逻辑反复触发。
    window.localStorage.removeItem(storageKey(TEXT_PREFIX, agentId))
  } catch {
    /* 本地存储不可用时只影响本机记忆 */
  }
}

/** 实际生效的结构化体型：用户已填的字段覆盖默认值，空字段回落默认 */
export function effectiveBodyProfileFields(agentId?: number): BodyProfile {
  const saved = loadBodyProfileFields(agentId)
  const result: BodyProfile = { ...DEFAULT_BODY_PROFILE }
  for (const field of BODY_PROFILE_FIELDS) {
    if (saved[field]) result[field] = saved[field]
  }
  return result
}

/** 把结构化体型拼成一句给模型的描述 */
export function formatBodyProfile(profile: BodyProfile): string {
  const parts: string[] = []
  if (profile.height) parts.push(`身高 ${profile.height}`)
  if (profile.build) parts.push(`体型${profile.build}`)
  if (profile.headRatio) parts.push(`头身比约 ${profile.headRatio}`)
  if (profile.bust) parts.push(profile.bust)
  if (profile.waist) parts.push(profile.waist)
  if (profile.hips) parts.push(profile.hips)
  if (profile.skin) parts.push(profile.skin)
  if (profile.extra) parts.push(profile.extra)
  return parts.join('，')
}

/** 实际生效体型的文字描述（默认 172cm 苗条的完整描述） */
export function effectiveBodyProfile(agentId?: number): string {
  return formatBodyProfile(effectiveBodyProfileFields(agentId))
}

/** 兼容旧接口：返回生效体型文字（原调用方直接当字符串用） */
export function loadBodyProfile(agentId?: number): string {
  return effectiveBodyProfile(agentId)
}

export function loadBodyReference(agentId?: number): string {
  try {
    return window.localStorage.getItem(storageKey(IMAGE_PREFIX, agentId)) ?? ''
  } catch {
    return ''
  }
}

export function saveBodyReference(
  agentId: number | undefined,
  dataUrl: string,
): boolean {
  try {
    const key = storageKey(IMAGE_PREFIX, agentId)
    if (dataUrl) {
      window.localStorage.setItem(key, dataUrl)
    } else {
      window.localStorage.removeItem(key)
    }
    return true
  } catch {
    return false
  }
}

export function clearBodyReference(agentId?: number): void {
  saveBodyReference(agentId, '')
}

/** 把用户选的全身参考图压成 3:4 的 data URL，避免 localStorage 爆掉 */
export async function fileToBodyReference(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = new window.Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('图片加载失败'))
      img.src = objectUrl
    })
    // 由大到小逐级压缩，直到编码后的 data URL 不超过 400KB。
    const sizes: Array<[number, number]> = [
      [768, 1024],
      [640, 853],
      [512, 683],
      [384, 512],
      [256, 341],
    ]
    const qualities = [0.86, 0.78, 0.7, 0.6]
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas 不可用')

    let smallest = ''
    for (const [TW, TH] of sizes) {
      for (const quality of qualities) {
        canvas.width = TW
        canvas.height = TH
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, TW, TH)
        const scale = Math.min(TW / img.naturalWidth, TH / img.naturalHeight)
        const w = img.naturalWidth * scale
        const h = img.naturalHeight * scale
        ctx.drawImage(img, (TW - w) / 2, (TH - h) / 2, w, h)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        if (!smallest || dataUrl.length < smallest.length) smallest = dataUrl
        if (dataUrlBytes(dataUrl) <= MAX_BODY_REFERENCE_BYTES) return dataUrl
      }
    }
    // 压缩到最小尺寸仍超限：拒绝保存，由调用方提示用户换图。
    if (!smallest || dataUrlBytes(smallest) > MAX_BODY_REFERENCE_BYTES) {
      throw new Error('参考图过大（上限 400KB），请压缩后重试')
    }
    return smallest
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * 清理本机保存的全部体型设定与参考图（登出时调用）。
 * 体型设定按 agent 隔离存储，登出时必须整体移除，避免下一个账号继承。
 */
export function clearAllBodyProfiles(): void {
  if (typeof window === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key) continue
      if (
        key.startsWith(STRUCT_PREFIX) ||
        key.startsWith(TEXT_PREFIX) ||
        key.startsWith(IMAGE_PREFIX)
      ) {
        keys.push(key)
      }
    }
    for (const key of keys) window.localStorage.removeItem(key)
  } catch {
    /* 本地存储不可用时忽略 */
  }
}

