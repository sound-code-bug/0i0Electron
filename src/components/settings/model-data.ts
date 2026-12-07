/**
 * 供应商预设目录与平台模型列表。
 *
 * 预设目录是客户端自带的静态清单，点哪个填哪个，减少手填协议和地址出错；
 * 平台模型目前是兜底清单，后端「模型接入」下发接口接通后由
 * `usePlatformModels` 换成真实数据（见文件末尾的注释）。
 */

/** 协议：决定请求体与鉴权头的写法 */
export type ProviderProtocol = 'chat' | 'responses' | 'anthropic' | 'gemini'

/** 供应商分类（对应设置页上的页签） */
export type ProviderCategory = 'model' | 'local'

export interface ProviderPreset {
  id: string
  name: string
  /** 显示用的主机地址 */
  host: string
  /** 默认请求地址 */
  baseUrl: string
  protocol: ProviderProtocol
  category: ProviderCategory
  /** 品牌色，只用于图标底色和描边 */
  color: string
  /** 去哪里拿 Key */
  keyHint?: string
}

export const PROVIDER_PROTOCOL_OPTIONS: { value: ProviderProtocol; label: string }[] = [
  { value: 'chat', label: 'Chat' },
  { value: 'responses', label: 'Responses' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Gemini' },
]

export const PROVIDER_CATEGORY_TABS: { key: ProviderCategory | 'all'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'model', label: '模型厂商' },
  { key: 'local', label: '本机' },
]

export const PROVIDER_CATEGORY_HINTS: Record<ProviderCategory, string> = {
  model: '模型厂商的 API',
  local: '跑在自己电脑上的模型',
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    host: 'api.anthropic.com',
    baseUrl: 'https://api.anthropic.com',
    protocol: 'anthropic',
    category: 'model',
    color: '#d97757',
    keyHint: '在 console.anthropic.com 获取 Key',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    host: 'generativelanguage.googleapis.com',
    baseUrl: 'https://generativelanguage.googleapis.com',
    protocol: 'gemini',
    category: 'model',
    color: '#4285f4',
    keyHint: '在 aistudio.google.com 获取 Key',
  },
  {
    id: 'xai',
    name: 'xAI',
    host: 'api.x.ai',
    baseUrl: 'https://api.x.ai/v1',
    protocol: 'chat',
    category: 'model',
    color: '#c9ced8',
    keyHint: '在 console.x.ai 获取 Key',
  },
  {
    id: 'openai',
    name: 'OpenAI Official',
    host: 'api.openai.com',
    baseUrl: 'https://api.openai.com/v1',
    protocol: 'responses',
    category: 'model',
    color: '#10a37f',
    keyHint: '在 platform.openai.com 获取 Key',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    host: 'api.deepseek.com',
    baseUrl: 'https://api.deepseek.com/v1',
    protocol: 'chat',
    category: 'model',
    color: '#4d6bfe',
    keyHint: '在 platform.deepseek.com 获取 Key',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    host: 'open.bigmodel.cn',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    protocol: 'chat',
    category: 'model',
    color: '#3f6bff',
    keyHint: '在 open.bigmodel.cn 获取 Key',
  },
  {
    id: 'kimi',
    name: 'Kimi',
    host: 'api.moonshot.cn',
    baseUrl: 'https://api.moonshot.cn/v1',
    protocol: 'chat',
    category: 'model',
    color: '#8a6bff',
    keyHint: '在 platform.moonshot.cn 获取 Key',
  },
  {
    id: 'bailian',
    name: 'Bailian (Qwen)',
    host: 'dashscope.aliyuncs.com',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    protocol: 'chat',
    category: 'model',
    color: '#615ced',
    keyHint: '在 bailian.console.aliyun.com 获取 Key',
  },
  {
    id: 'stepfun',
    name: 'StepFun',
    host: 'api.stepfun.com',
    baseUrl: 'https://api.stepfun.com/v1',
    protocol: 'chat',
    category: 'model',
    color: '#14c8b4',
    keyHint: '在 platform.stepfun.com 获取 Key',
  },
  {
    id: 'minimax-cn',
    name: 'MiniMax (China)',
    host: 'api.minimaxi.com',
    baseUrl: 'https://api.minimaxi.com/v1',
    protocol: 'chat',
    category: 'model',
    color: '#ff6a3d',
    keyHint: '在 platform.minimaxi.com 获取 Key',
  },
  {
    id: 'minimax-global',
    name: 'MiniMax (Global)',
    host: 'api.minimax.io',
    baseUrl: 'https://api.minimax.io/v1',
    protocol: 'chat',
    category: 'model',
    color: '#ff6a3d',
    keyHint: '在 platform.minimax.io 获取 Key',
  },
  {
    id: 'volcengine',
    name: '火山引擎 Ark',
    host: 'ark.cn-beijing.volces.com',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    protocol: 'chat',
    category: 'model',
    color: '#4d8dff',
    keyHint: '在 console.volcengine.com 获取 Key',
  },
  {
    id: 'qianfan',
    name: '百度千帆 Coding Plan',
    host: 'qianfan.baidubce.com',
    baseUrl: 'https://qianfan.baidubce.com/v2',
    protocol: 'chat',
    category: 'model',
    color: '#4b63ff',
    keyHint: '在 console.bce.baidu.com 获取 Key',
  },
  {
    id: 'mimo',
    name: '小米 MiMo',
    host: 'api.xiaomimimo.com',
    baseUrl: 'https://api.xiaomimimo.com/v1',
    protocol: 'chat',
    category: 'model',
    color: '#ff7a1a',
    keyHint: '在 platform.xiaomimimo.com 获取 Key',
  },
  {
    id: 'modelscope',
    name: 'ModelScope',
    host: 'api-inference.modelscope.cn',
    baseUrl: 'https://api-inference.modelscope.cn/v1',
    protocol: 'chat',
    category: 'model',
    color: '#6d5cff',
    keyHint: '在 modelscope.cn 获取 Token',
  },
  {
    id: 'longcat',
    name: 'Longcat',
    host: 'api.longcat.chat',
    baseUrl: 'https://api.longcat.chat/openai/v1',
    protocol: 'chat',
    category: 'model',
    color: '#22c55e',
    keyHint: '在 longcat.chat 获取 Key',
  },
  {
    id: 'ollama',
    name: 'Ollama',
    host: '127.0.0.1:11434',
    baseUrl: 'http://127.0.0.1:11434/v1',
    protocol: 'chat',
    category: 'local',
    color: '#94a3b8',
    keyHint: '本机服务不需要 Key，留空即可',
  },
  // {
  //   id: 'lmstudio',
  //   name: 'LM Studio',
  //   host: '127.0.0.1:1234',
  //   baseUrl: 'http://127.0.0.1:1234/v1',
  //   protocol: 'chat',
  //   category: 'local',
  //   color: '#a78bfa',
  //   keyHint: '本机服务不需要 Key，留空即可',
  // },
]

/** 本机供应商允许不填 Key */
export function presetAllowsEmptyKey(presetId?: string): boolean {
  if (!presetId) return false
  const preset = PROVIDER_PRESETS.find((item) => item.id === presetId)
  return preset?.category === 'local'
}

/** 平台下发的模型（选定后按积分计费） */
export interface PlatformModel {
  /** 与后端 cfg_ai_model_definition.model_identifier 一致 */
  id: string
  label: string
  provider: string
  /** 供应商预设 id，用于取 logo */
  presetId?: string
  /** 后台配置的能力开关，客户端先按 true 兜底 */
  tools: boolean
}

/**
 * 平台模型兜底清单。
 *
 * 后端目前只给了管理后台用的 `/agents/model-options`，客户端侧的下发接口
 * （计划 `/client/models`）还没有，所以这里先列出后台已接入的几个模型。
 * 接口接通后把这张表换成请求结果，选择弹层和「积分 / 免积分」标记不用动。
 */
export const PLATFORM_MODELS: PlatformModel[] = []

/** 供应商卡片上的一个字符标记：取第一个词的首字，中英文都只出一个字 */
export function providerInitials(name: string): string {
  const first = name.trim().split(/[\s（(]/)[0] ?? ''
  return first.slice(0, 1).toUpperCase()
}
