/**
 * 出图背景 / 色调 / 光线 / 氛围增强层。
 *
 * 关键词仍由模型提供（scene / background / mood）；这里只做三件事：
 * 1. 模型连续复用「窗边/卧室/沙发」这类默认背景时，按最近使用记录换一个地点；
 * 2. 给已有背景补前景/中景/背景层次；用户明确要纯色/白底时尊重原要求；
 * 3. 每轮轮换色调、光线、氛围，避免每张都是暖光/柔光/低对比。
 *
 * 用户明确指定的具体地点或氛围不会被覆盖，只补缺失的层次。
 */

type SceneType = 'indoor' | 'outdoor' | 'any'
type SceneTime = 'day' | 'dusk' | 'night' | 'any'

interface SceneVariant {
  key: string
  text: string
  type: 'indoor' | 'outdoor'
  time?: SceneTime
}

interface MoodVariant {
  key: string
  text: string
  type: SceneType
  time: SceneTime
}

const SCENE_VARIANTS: SceneVariant[] = [
  {
    key: 'cafe',
    type: 'indoor',
    text: '街角咖啡馆靠窗的高脚桌，玻璃上有细密水汽，木质吧台与绿植在中景，窗外行人虚化',
  },
  {
    key: 'bookstore',
    type: 'indoor',
    text: '旧书店两排高书架之间的窄走道，暖黄台灯，纸张与木头的纹理，纵深明显',
  },
  {
    key: 'rooftop',
    type: 'outdoor',
    text: '傍晚的城市天台，远处楼群与晚霞，栏杆和晾衣绳在前景，风吹动头发',
  },
  {
    key: 'rainstreet',
    type: 'outdoor',
    text: '雨后的便利店门口，湿润路面反射霓虹，透明雨棚，夜色与冷蓝光',
  },
  {
    key: 'subway',
    type: 'indoor',
    text: '清晨地铁站台，远处列车灯带，金属与瓷砖的反光，稀疏行人',
  },
  {
    key: 'park',
    type: 'outdoor',
    text: '傍晚公园长椅，银杏落叶，远处湖面与慢跑的人，金色逆光',
  },
  {
    key: 'kitchen',
    type: 'indoor',
    text: '早晨的家庭厨房，煎蛋和咖啡杯，窗台绿植，蒸汽与晨光',
  },
  {
    key: 'balcony',
    type: 'outdoor',
    text: '黄昏阳台，晾着的白衬衫与三角梅，城市天际线，暖橙色光',
  },
  {
    key: 'library',
    type: 'indoor',
    text: '大学图书馆长廊，高窗与书架，灰尘在光柱里，安静纵深',
  },
  {
    key: 'beach',
    type: 'outdoor',
    text: '海边木栈道，潮水与礁石，海风，远处帆船，蓝调时刻',
  },
  {
    key: 'nightmarket',
    type: 'outdoor',
    text: '夜市小吃摊，暖黄灯泡与蒸汽，模糊人群，霓虹招牌',
  },
  {
    key: 'recordstore',
    type: 'indoor',
    text: '唱片店，黑胶架与海报，暖光，木质地板',
  },
  {
    key: 'gallery',
    type: 'indoor',
    text: '美术馆白墙展厅，一幅大画，抛光地面反光，极简空间',
  },
  {
    key: 'train',
    type: 'indoor',
    text: '夜行列车靠窗座位，窗外流动的城市灯带，车厢暖光',
  },
  {
    key: 'snowstreet',
    type: 'outdoor',
    text: '雪后街道，路灯与积雪，呼出的白气，冷蓝与暖黄对比',
  },
  {
    key: 'flowermarket',
    type: 'outdoor',
    text: '清晨花市，成排鲜花与塑料棚，湿润地面，柔和侧光',
  },
  {
    key: 'campus',
    type: 'indoor',
    text: '校园走廊，储物柜与公告栏，午后光斑，纵深明显',
  },
  {
    key: 'car',
    type: 'indoor',
    text: '夜晚车内副驾，窗外雨滴与路灯，仪表盘微光',
  },
  {
    key: 'onsen',
    type: 'indoor',
    text: '日式温泉旅馆木廊，纸门与庭院，蒸汽，柔和自然光',
  },
  {
    key: 'studio',
    type: 'indoor',
    text: '摄影棚背景纸与柔光箱，极简空间，商业人像光',
  },
  {
    key: 'forest',
    type: 'outdoor',
    text: '清晨森林小径，薄雾与光柱，苔藓与蕨类，景深',
  },
  {
    key: 'river',
    type: 'outdoor',
    text: '黄昏河堤，栏杆与远处桥梁，水面反光，晚风',
  },
]

const MOOD_VARIANTS: MoodVariant[] = [
  {
    key: 'warm-film',
    type: 'indoor',
    time: 'day',
    text: '暖金色调，低对比胶片质感，午后斜光穿过窗棂，空气里有细微尘埃和柔雾',
  },
  {
    key: 'cool-morning',
    type: 'any',
    time: 'day',
    text: '冷蓝晨光，低饱和，薄雾与柔光，皮肤干净通透',
  },
  {
    key: 'golden-hour',
    type: 'outdoor',
    time: 'dusk',
    text: '金橙逆光，长阴影，发丝轮廓光，暖调高光与柔和暗部',
  },
  {
    key: 'teal-orange',
    type: 'outdoor',
    time: 'night',
    text: '青橙电影感，硬质侧光，湿润表面反光，高对比暗部',
  },
  {
    key: 'pastel',
    type: 'indoor',
    time: 'day',
    text: '低饱和粉彩色调，柔光与浅景深，轻微梦幻感',
  },
  {
    key: 'moody-night',
    type: 'indoor',
    time: 'night',
    text: '深蓝暗调，暖黄实用光，暗部厚重，局部霓虹反光',
  },
  {
    key: 'neon-rain',
    type: 'outdoor',
    time: 'night',
    text: '霓虹紫青色调，雨丝与湿地反光，夜景高对比',
  },
  {
    key: 'overcast',
    type: 'any',
    time: 'day',
    text: '阴天柔光，灰调低饱和，空气湿润，细节柔和',
  },
  {
    key: 'candle-warm',
    type: 'indoor',
    time: 'night',
    text: '烛光暖黄，暗部深邃，皮肤柔光，安静私密',
  },
  {
    key: 'hard-sun',
    type: 'outdoor',
    time: 'day',
    text: '硬质阳光，高对比清晰阴影，蓝天与高饱和',
  },
  {
    key: 'soft-studio',
    type: 'indoor',
    time: 'any',
    text: '柔光箱与反光板，低对比干净光，商业人像质感',
  },
  {
    key: 'nostalgic',
    type: 'any',
    time: 'any',
    text: '褪色暖调，胶片颗粒，轻微漏光，怀旧氛围',
  },
  {
    key: 'fresh-green',
    type: 'outdoor',
    time: 'day',
    text: '清新绿调，树叶光斑，自然光，微风',
  },
  {
    key: 'blue-hour',
    type: 'any',
    time: 'dusk',
    text: '蓝调时刻，冷蓝环境光与暖色灯光对比，安静长曝光感',
  },
  {
    key: 'snow-cool',
    type: 'outdoor',
    time: 'day',
    text: '冷白与浅蓝，雪地反光，清透高光，呼气白雾',
  },
  {
    key: 'summer-bright',
    type: 'outdoor',
    time: 'day',
    text: '明亮高饱和，强烈阳光，蓝天与清晰阴影，夏日感',
  },
]

const SCENE_TIMES: Record<string, SceneTime> = {
  cafe: 'day',
  bookstore: 'day',
  rooftop: 'dusk',
  rainstreet: 'night',
  subway: 'day',
  park: 'dusk',
  kitchen: 'day',
  balcony: 'dusk',
  library: 'day',
  beach: 'dusk',
  nightmarket: 'night',
  recordstore: 'day',
  gallery: 'day',
  train: 'night',
  snowstreet: 'day',
  flowermarket: 'day',
  campus: 'day',
  car: 'night',
  onsen: 'day',
  studio: 'any',
  forest: 'day',
  river: 'dusk',
}

const KEY_PATTERNS: Array<[string, RegExp]> = [
  ['cafe', /咖啡|吧台|coffee|latte/i],
  ['bookstore', /书店|书架|图书馆|library/i],
  ['rooftop', /天台|屋顶|楼顶|rooftop/i],
  ['beach', /海边|沙滩|栈道|beach/i],
  ['subway', /地铁|站台|列车|train/i],
  ['park', /公园|长椅|草地|湖面|park/i],
  ['kitchen', /厨房|早餐|灶台|kitchen/i],
  ['balcony', /阳台|balcony/i],
  ['nightmarket', /夜市|小吃摊|market/i],
  ['gallery', /美术馆|展厅|画廊|gallery/i],
  ['campus', /校园|教室|走廊|储物柜/i],
  ['forest', /森林|树林|小径|forest/i],
  ['river', /河堤|河边|桥梁|river/i],
  ['car', /车内|副驾|驾驶座/i],
  ['onsen', /温泉|榻榻米|纸门/i],
  ['studio', /摄影棚|背景纸|柔光箱|studio/i],
  ['snowstreet', /雪|snow/i],
  ['rainstreet', /雨|rain/i],
  // 这些是模型最常复用的默认背景，归为 generic，连续出现时会被换掉。
  ['generic', /卧室|房间|客厅|沙发|床|窗边|室内|家里|屋内|窗前/i],
]

const GENERIC_KEYS = new Set(['generic'])

const KEY_LABELS: Record<string, string> = {
  cafe: '咖啡馆',
  bookstore: '书店',
  rooftop: '城市天台',
  rainstreet: '雨后街道',
  subway: '地铁站台',
  park: '公园',
  kitchen: '厨房',
  balcony: '阳台',
  library: '图书馆',
  beach: '海边',
  nightmarket: '夜市',
  recordstore: '唱片店',
  gallery: '美术馆',
  train: '列车车厢',
  snowstreet: '雪后街道',
  flowermarket: '花市',
  campus: '校园走廊',
  car: '车内',
  onsen: '温泉旅馆',
  studio: '摄影棚',
  forest: '森林',
  river: '河堤',
  generic: '室内',
}

const INDOOR_KEYS = new Set([
  'cafe',
  'bookstore',
  'subway',
  'kitchen',
  'library',
  'recordstore',
  'gallery',
  'train',
  'campus',
  'car',
  'onsen',
  'studio',
  'generic',
])

/** 每个会话最近用过的背景/色调，避免连续重复 */
const recentByConversation = new Map<string, string[]>()
const GLOBAL_RECENT_KEY = '__global__'

function hash(input: string): number {
  let h = 0
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0
  }
  return Math.abs(h)
}

function recentKey(conversationId?: string): string {
  return conversationId || 'default'
}

function getRecent(conversationId?: string): string[] {
  const local = recentByConversation.get(recentKey(conversationId)) ?? []
  const global = recentByConversation.get(GLOBAL_RECENT_KEY) ?? []
  // 合并全局记录：新开对话测试时也不会连续拿到同一个默认背景。
  return Array.from(new Set([...local, ...global])).slice(-16)
}

function remember(conversationId: string | undefined, tokens: string[]): void {
  const key = recentKey(conversationId)
  const localNext = [...(recentByConversation.get(key) ?? []), ...tokens].slice(-10)
  recentByConversation.set(key, localNext)
  const globalNext = [
    ...(recentByConversation.get(GLOBAL_RECENT_KEY) ?? []),
    ...tokens,
  ].slice(-10)
  recentByConversation.set(GLOBAL_RECENT_KEY, globalNext)
}

function detectBackgroundKey(text: string): string {
  for (const [key, pattern] of KEY_PATTERNS) {
    if (pattern.test(text)) return key
  }
  return ''
}

function detectSceneType(text: string, key: string): 'indoor' | 'outdoor' {
  if (INDOOR_KEYS.has(key)) return 'indoor'
  if (key !== '' && key !== 'generic') return 'outdoor'
  if (/室内|屋内|房间|卧室|客厅|厨房|咖啡|书店|地铁|车厢|车内|摄影棚/.test(text)) {
    return 'indoor'
  }
  if (/室外|户外|街|公园|海边|沙滩|森林|河|天台|阳台|花市|夜市|雪地/.test(text)) {
    return 'outdoor'
  }
  return 'indoor'
}

function detectSceneTime(text: string): SceneTime {
  if (/夜|深夜|午夜|月光|霓虹/.test(text)) return 'night'
  if (/黄昏|傍晚|日落|夕阳|蓝调/.test(text)) return 'dusk'
  if (/清晨|早晨|早上|午后|白天|正午|阳光/.test(text)) return 'day'
  return 'any'
}

function moodCompatible(mood: MoodVariant, type: 'indoor' | 'outdoor', time: SceneTime): boolean {
  if (mood.type !== 'any' && mood.type !== type) return false
  if (time === 'any') {
    // 没有明确时间时默认用日间/黄昏氛围；夜景氛围只在明确说夜/晚时启用。
    return mood.time !== 'night'
  }
  return mood.time === 'any' || mood.time === time
}

function moodSceneAllowed(moodKey: string, sceneKey: string): boolean {
  if (moodKey === 'soft-studio') {
    return sceneKey === 'studio' || sceneKey === 'gallery'
  }
  if (moodKey === 'snow-cool') {
    return sceneKey === 'snowstreet'
  }
  if (moodKey === 'fresh-green') {
    return (
      sceneKey === '' ||
      ['park', 'forest', 'flowermarket', 'campus', 'river'].includes(sceneKey)
    )
  }
  return true
}

function pickMood(
  seed: string,
  recent: string[],
  type: 'indoor' | 'outdoor',
  time: SceneTime,
  sceneKey: string,
): { key: string; text: string } {
  const used = new Set(recent.filter((item) => item.startsWith('mood:')).map((item) => item.slice(5)))
  const compatible = MOOD_VARIANTS.filter(
    (mood) =>
      moodCompatible(mood, type, time) && moodSceneAllowed(mood.key, sceneKey),
  )
  const fallbackCompatible = MOOD_VARIANTS.filter((mood) =>
    moodCompatible(mood, type, time),
  )
  const candidatePool =
    compatible.length > 0
      ? compatible
      : fallbackCompatible.length > 0
        ? fallbackCompatible
        : MOOD_VARIANTS
  const fresh = candidatePool.filter((mood) => !used.has(mood.key))
  const pool = fresh.length > 0 ? fresh : candidatePool
  const chosen = pool[hash(seed) % pool.length]
  return { key: chosen.key, text: chosen.text }
}

function pickScene(seed: string, recent: string[]): SceneVariant {
  const used = new Set(recent.filter((item) => item.startsWith('scene:')).map((item) => item.slice(6)))
  const candidates = SCENE_VARIANTS.filter((item) => !used.has(item.key))
  const pool = candidates.length > 0 ? candidates : SCENE_VARIANTS
  const chosen = pool[hash(seed) % pool.length]
  return { ...chosen, time: SCENE_TIMES[chosen.key] ?? 'any' }
}

function depthHint(framing: 'close_up' | 'upper_body' | 'full_body' | undefined): string {
  if (framing === 'close_up') {
    return '背景轻微虚化但能辨认环境，不要纯色或白墙'
  }
  if (framing === 'full_body') {
    return '前景、中景、背景层次清楚，环境完整、材质真实，不要纯色或空白背景'
  }
  return '背景有景深，人物清晰，环境细节可辨认，不要纯色或棚拍白墙'
}

const PLAIN_BACKGROUND_RE =
  /纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照/i
const NEGATED_PLAIN_BACKGROUND_RE =
  /(?:不要|别用|避免)\s*(?:纯色背景|纯白背景|纯黑(?:色)?(?:背景|布景|幕墙)|黑色(?:背景|幕墙)|黑底|白底|白墙|单色背景|简洁背景|干净背景|透明背景|证件照)/i

export function isPlainBackgroundRequest(text: string): boolean {
  const value = String(text ?? '').trim()
  return PLAIN_BACKGROUND_RE.test(value) && !NEGATED_PLAIN_BACKGROUND_RE.test(value)
}

function atmosphereLine(moodText: string): string {
  return `色调/光线/氛围：${moodText}`
}

/**
 * 返回追加到出图 prompt 的环境与氛围描述。
 * - 模型给了 background / mood：尊重它，只补层次；
 * - 模型给了具体的 scene 地点：保留地点，补色调/光线/氛围；
 * - 模型复用了 generic 背景或没给地点：换一个最近没用过的地点和氛围。
 */
export function enhanceBackground(
  sceneText: string,
  background: string,
  conversationId: string | undefined,
  framing: 'close_up' | 'upper_body' | 'full_body' | undefined,
  moodOverride: string,
): string {
  const seedBase = `${conversationId ?? 'default'}:${sceneText}:${background}:${moodOverride}:${Date.now()}`
  const recent = getRecent(conversationId)
  const explicitBackground = background.trim()
  const explicitMood = moodOverride.trim()
  const plainBackground = isPlainBackgroundRequest(
    `${explicitBackground} ${sceneText}`
  )
  const detected = detectBackgroundKey(`${background} ${sceneText}`)
  const type = detectSceneType(`${background} ${sceneText}`, detected)
  const time = detectSceneTime(`${background} ${sceneText}`)
  const repeated = detected !== '' && recent.includes(`scene:${detected}`)
  const explicitSpecific = detected !== '' && !GENERIC_KEYS.has(detected)
  const shouldFallback =
    explicitBackground === '' &&
    !explicitSpecific &&
    (detected === '' || repeated)

  // 换地点时用新地点自身的室内/外与时间选氛围，避免“傍晚天台 + 阴天柔光”这种错配。
  const fallbackVariant = shouldFallback ? pickScene(seedBase, recent) : null
  const moodType = fallbackVariant?.type ?? type
  const moodTime = fallbackVariant ? (fallbackVariant.time ?? 'any') : time
  const moodSceneKey = fallbackVariant?.key ?? detected
  const pickedMood = pickMood(seedBase, recent, moodType, moodTime, moodSceneKey)
  const moodText = explicitMood !== '' ? explicitMood : pickedMood.text
  const moodToken = explicitMood !== '' ? 'mood:custom' : `mood:${pickedMood.key}`

  if (plainBackground) {
    const requestedLabel =
      `${explicitBackground} ${sceneText}`.match(PLAIN_BACKGROUND_RE)?.[0] ?? ''
    remember(conversationId, [moodToken])
    return `环境背景：${explicitBackground || requestedLabel || '简洁纯色背景'}；`
      + `保持背景干净、无多余物件；${atmosphereLine(moodText)}。`
  }

  if (explicitBackground !== '') {
    remember(conversationId, [
      ...(detected !== '' ? [`scene:${detected}`] : []),
      moodToken,
    ])
    return `环境背景：${explicitBackground}；${atmosphereLine(moodText)}；${depthHint(framing)}。`
  }

  if (explicitSpecific) {
    // 用户/模型给了具体地点，保留地点，只补色调、光线、氛围和景深。
    remember(conversationId, [`scene:${detected}`, moodToken])
    const label = KEY_LABELS[detected] ?? detected
    return `环境背景细化：保持当前「${label}」地点；${atmosphereLine(moodText)}；${depthHint(framing)}。`
  }

  if (detected !== '' && !repeated) {
    // 第一次出现的室内默认背景：保留，但补色调/光线/氛围，下一轮再换。
    remember(conversationId, [`scene:${detected}`, moodToken])
    return `环境背景细化：保持当前室内地点；${atmosphereLine(moodText)}；${depthHint(framing)}。`
  }

  // 没有地点，或连续复用默认背景：换一个最近没用过的具体地点和氛围。
  const variant = fallbackVariant ?? pickScene(seedBase, recent)
  remember(conversationId, [`scene:${variant.key}`, moodToken])
  return `环境背景（换一个和最近不同的地点）：${variant.text}；${atmosphereLine(moodText)}；${depthHint(framing)}。`
}

export const BACKGROUND_NEGATIVE_PROMPT =
  '纯色背景、空白背景、单调背景、棚拍白墙、模糊背景、重复背景、背景过曝、死白、脏色、灰蒙蒙、光线平淡、塑料反光'
