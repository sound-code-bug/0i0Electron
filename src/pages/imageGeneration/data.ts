/** 文生图 API 模板 */
export const IMAGE_API = 'https://coresg-normal.trae.ai/api/ide/v1/text_to_image'

/** 生成模式 */
export type Mode = 'text' | 'image'

/** 风格选项（选中后注入提示词，实际影响生成效果） */
export const MODELS = [
  { key: 'real', name: '真人', desc: '写实摄影，自然光影，高细节', prompt: 'realistic photography, photorealistic, natural lighting, high detail, 8k' },
  { key: 'anime', name: '动画', desc: '动漫风格，色彩鲜明，细节丰富', prompt: 'anime style, vibrant colors, detailed illustration, expressive eyes' },
] as const

export type ModelKey = (typeof MODELS)[number]['key']

/** 写实方向负向词：压制动漫/插画/绘画/3D 渲染与常见低质、崩坏、水印，提升真人感 */
const REALISM_NEGATIVE = [
  'anime', 'illustration', 'cartoon', 'drawing', 'painting', 'comic', 'manga',
  '3d render', 'cgi', 'digital art', 'digital painting', 'vector', 'sketch',
  'low quality', 'lowres', 'blurry', 'distorted', 'deformed', 'disfigured',
  'bad anatomy', 'bad hands', 'extra fingers', 'missing fingers', 'extra limbs',
  'bad proportions', 'mutation', 'watermark', 'text', 'logo', 'signature', 'jpeg artifacts',
].join(', ')

/** 按风格返回负向提示词：写实类强压动漫/插画/绘画与 3D 渲染；其余风格由后端兜底 */
export function negativePromptForModel(model: ModelKey): string {
  return model === 'real' ? REALISM_NEGATIVE : ''
}

/** 风格预设选项 */
export const STYLE_PRESETS = [
  { name: '写实摄影', prompt: 'realistic photography, natural lighting, high detail, 8k' },
  { name: '日系动漫', prompt: 'anime style, vibrant colors, detailed illustration, expressive eyes' },
  { name: '油画', prompt: 'classical oil painting, rich brush strokes, warm tones, canvas texture' },
  { name: '胶片', prompt: 'analog film photography, kodak grain, soft natural light, nostalgic tones' },
]

/** 提示词强度档位 */
export const STRENGTH_LEVELS = [
  { key: 'low', label: '低', value: 30 },
  { key: 'mid', label: '中', value: 60 },
  { key: 'high', label: '高', value: 90 },
] as const

export type StrengthKey = (typeof STRENGTH_LEVELS)[number]['key']

/** 角色模板一级标签 */
export const TEMPLATE_TABS = [
  { key: 'template', label: '模板' },
  { key: 'character', label: '角色' },
  { key: 'clothing', label: '服饰' },
  { key: 'background', label: '背景' },
  { key: 'camera', label: '镜头' },
]

/** 命名模板卡片 */
export interface TemplateCard {
  name: string
  prompt: string
}

/** 命名模板（模板 tab 下的预设形象） */
export const TEMPLATE_TEMPLATE_CARDS: TemplateCard[] = [
  { name: '古风侠客', prompt: 'ancient chinese swordsman in green robe, holding sword, bamboo forest, wuxia style' },
  { name: '汉服女', prompt: 'chinese hanfu woman, elegant traditional dress, soft light, delicate makeup' },
  { name: '狐妖少女', prompt: 'fox spirit girl with pink hair and fox ears, ethereal glow, anime style' },
  { name: '职场ol', prompt: 'office lady in white shirt and skirt, modern office, professional look' },
  { name: '邻家姐姐', prompt: 'girl next door in casual sweater, warm smile, cozy home background' },
  { name: '霸总', prompt: 'domineering CEO man in black suit, cold expression, luxury office, cinematic' },
]

/** 子分类：选项 */
export interface TemplateSubCategory {
  key: string
  label: string
  options: string[]
}

/** 分类（二级）：角色 / 服饰 / 镜头 / 背景 */
export interface TemplateCategory {
  key: string
  label: string
  subCategories: TemplateSubCategory[]
}

/** 角色 / 服饰 / 镜头 / 背景 的分类（精简版，保留三级选择结构） */
export const TEMPLATE_CATEGORIES: Record<'character' | 'clothing' | 'camera' | 'background', TemplateCategory[]> = {
  character: [
    {
      key: 'appearance',
      label: '形象',
      subCategories: [
        { key: 'gender', label: '性别', options: ['男性', '女性', '中性'] },
        { key: 'age', label: '年龄', options: ['少女', '青年', '轻熟', '成熟'] },
        { key: 'temperament', label: '气质', options: ['清冷疏离', '甜美可爱', '高冷禁欲', '温婉贤淑'] },
      ],
    },
  ],
  clothing: [
    {
      key: 'style',
      label: '风格',
      subCategories: [
        { key: 'type', label: '服装', options: ['现代', '汉服', '制服', '礼服'] },
        { key: 'color', label: '颜色', options: ['黑色', '白色', '红色', '粉色', '蓝色'] },
      ],
    },
  ],
  camera: [
    {
      key: 'shot',
      label: '镜头',
      subCategories: [
        { key: 'range', label: '景别', options: ['特写', '半身', '全身', '远景'] },
        { key: 'angle', label: '角度', options: ['正面', '侧面', '俯拍', '仰拍'] },
        { key: 'focal', label: '焦段', options: ['35mm', '50mm', '85mm'] },
      ],
    },
  ],
  background: [
    {
      key: 'place',
      label: '环境',
      subCategories: [
        { key: 'location', label: '场所', options: ['室内', '室外', '城市', '自然'] },
        { key: 'light', label: '光线', options: ['白天', '黄昏', '夜晚', '逆光'] },
      ],
    },
  ],
}

/** 尺寸选项 */
export const SIZE_OPTIONS = [
  { label: '1:1', value: 'square_hd', desc: '1920 × 1920' },
  { label: '4:3', value: 'ratio_4_3', desc: '2560 × 1920' },
  { label: '3:2', value: 'ratio_3_2', desc: '2400 × 1600' },
  { label: '16:9', value: 'landscape_16_9', desc: '2560 × 1440' },
  { label: '3:4', value: 'ratio_3_4', desc: '1920 × 2560' },
  { label: '2:3', value: 'ratio_2_3', desc: '1600 × 2400' },
  { label: '9:16', value: 'portrait_16_9', desc: '1440 × 2560' },
] as const

/** 图片比例选项的 key 类型 */
export type ImageSizeKey = (typeof SIZE_OPTIONS)[number]['value']

/** 图片比例 → 展示用 aspect 类 */
export const RATIO_CLASS: Record<ImageSizeKey, string> = {
  square_hd: 'aspect-square',
  ratio_4_3: 'aspect-4/3',
  ratio_3_2: 'aspect-3/2',
  landscape_16_9: 'aspect-16/9',
  ratio_3_4: 'aspect-3/4',
  ratio_2_3: 'aspect-2/3',
  portrait_16_9: 'aspect-9/16',
}

/** 单次生成数量 */
export const COUNT_OPTIONS = [1, 2, 4]

/** 已生成图片 */
export interface GeneratedImage {
  id: string
  url: string
  prompt: string
}

/** 模拟 AI 优化：为输入内容追加光影、氛围、构图、画质等修饰 */
export const enhancePrompt = (text: string): string =>
  `${text}，柔和的光影洒落，雾气缓缓流动，层次分明，细节丰富，电影感构图，8K 高清画质，色彩细腻`

/** 生成图片 API URL（示例图也走此地址） */
export const presetImageUrl = (prompt: string): string =>
  `${IMAGE_API}?prompt=${encodeURIComponent(prompt)}&image_size=square`
