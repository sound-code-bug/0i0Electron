import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import type { Options } from 'react-markdown'

/**
 * 模型偶尔会返回带 class 的 HTML 片段，或把标签二次转义成 `\<div>`。
 * 这里允许基础 HTML，并保留 class 用于业务样式，其余危险属性和标签由
 * rehype-sanitize 默认规则过滤。
 */
const sanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...(defaultSchema.attributes ?? {}),
    '*': [...(defaultSchema.attributes?.['*'] ?? []), 'className'],
  },
}

export const SAFE_REHYPE_PLUGINS: Options['rehypePlugins'] = [
  rehypeRaw,
  [rehypeSanitize, sanitizeSchema],
]

/** 将常见的二次转义 HTML 标签还原，避免它们以字面量文本显示。 */
export function normalizeMarkdownSource(source: string): string {
  return source.replace(/\\</g, '<')
}
