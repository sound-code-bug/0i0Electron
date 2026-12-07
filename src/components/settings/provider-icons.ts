import baiduColor from '@/assets/provider-icons/baidu-color.svg?raw'
import bailianColor from '@/assets/provider-icons/bailian-color.svg?raw'
import claudeColor from '@/assets/provider-icons/claude-color.svg?raw'
import deepseekColor from '@/assets/provider-icons/deepseek-color.svg?raw'
import geminiColor from '@/assets/provider-icons/gemini-color.svg?raw'
import kimiColor from '@/assets/provider-icons/kimi-color.svg?raw'
import lmstudio from '@/assets/provider-icons/lmstudio.svg?raw'
import longcatColor from '@/assets/provider-icons/longcat-color.svg?raw'
import minimaxColor from '@/assets/provider-icons/minimax-color.svg?raw'
import modelscopeColor from '@/assets/provider-icons/modelscope-color.svg?raw'
import ollama from '@/assets/provider-icons/ollama.svg?raw'
import openai from '@/assets/provider-icons/openai.svg?raw'
import stepfunColor from '@/assets/provider-icons/stepfun-color.svg?raw'
import volcengineColor from '@/assets/provider-icons/volcengine-color.svg?raw'
import xai from '@/assets/provider-icons/xai.svg?raw'
import xiaomimimo from '@/assets/provider-icons/xiaomimimo.svg?raw'
import zhipuColor from '@/assets/provider-icons/zhipu-color.svg?raw'

export interface ProviderIconAsset {
  /** svg 原文，渲染时拆成 viewBox + 内联路径 */
  svg: string
  /**
   * true = 品牌彩色版，保留自带填充色；
   * false = 品牌本身就是单色标（OpenAI、xAI、Ollama 这些），跟随主题正文色。
   */
  colored: boolean
}

/**
 * 供应商 logo。
 *
 * 图标来自 lobehub.com/icons（@lobehub/icons-static-svg），彩色版优先：
 * 彩色 svg 里自带 fill，单色 svg 用 fill="currentColor"。文件在
 * src/assets/provider-icons/，要换图标直接替换同名 svg。
 */
export const PROVIDER_ICONS: Record<string, ProviderIconAsset> = {
  // Anthropic 官方标就是 Claude 的星芒
  anthropic: { svg: claudeColor, colored: true },
  gemini: { svg: geminiColor, colored: true },
  xai: { svg: xai, colored: false },
  openai: { svg: openai, colored: false },
  deepseek: { svg: deepseekColor, colored: true },
  zhipu: { svg: zhipuColor, colored: true },
  kimi: { svg: kimiColor, colored: true },
  bailian: { svg: bailianColor, colored: true },
  stepfun: { svg: stepfunColor, colored: true },
  // 两个 MiniMax 用同一个标
  'minimax-cn': { svg: minimaxColor, colored: true },
  'minimax-global': { svg: minimaxColor, colored: true },
  volcengine: { svg: volcengineColor, colored: true },
  // 百度千帆归到百度品牌标
  qianfan: { svg: baiduColor, colored: true },
  mimo: { svg: xiaomimimo, colored: false },
  modelscope: { svg: modelscopeColor, colored: true },
  longcat: { svg: longcatColor, colored: true },
  ollama: { svg: ollama, colored: false },
  lmstudio: { svg: lmstudio, colored: false },
}

/** 这个供应商的图标是不是自带彩色 */
export function isColoredProviderIcon(presetId?: string): boolean {
  return Boolean(presetId && PROVIDER_ICONS[presetId]?.colored)
}
