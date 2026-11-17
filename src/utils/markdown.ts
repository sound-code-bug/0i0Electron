import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import type { Options } from 'react-markdown'

/**
 * 模型偶尔会返回带 class 的 HTML 片段，或把标签二次转义成 `\<div>`。
 * 这里允许基础 HTML，但 className 只放开给 code / span / div，且每个类名
 * 必须以 `md-`（业务样式）或 `language-`（代码高亮）开头；其余标签的 class
 * 会被剥离。顺序必须是 rehypeRaw → rehypeSanitize，先解析 HTML 再过滤。
 */
const SAFE_CLASS_PATTERN = /^(?:md-|language-|rp-action$)/

/** defaultSchema 中单标签的属性定义列表 */
type AttributeDefinitions = NonNullable<typeof defaultSchema.attributes>[string]

/** 去掉某标签上默认放行的 className（只保留我们显式允许的 code / span / div） */
function withoutClassName(
  definitions: AttributeDefinitions,
): AttributeDefinitions {
  return definitions.filter((definition) =>
    Array.isArray(definition)
      ? definition[0] !== 'className'
      : definition !== 'className',
  )
}

const baseAttributes: Record<string, AttributeDefinitions> = Object.fromEntries(
  Object.entries(defaultSchema.attributes ?? {}).map(([tag, definitions]) => [
    tag,
    withoutClassName(definitions),
  ]),
)

const sanitizeSchema: typeof defaultSchema = {
  ...defaultSchema,
  attributes: {
    ...baseAttributes,
    code: [
      ...(baseAttributes.code ?? []),
      ['className', SAFE_CLASS_PATTERN],
    ],
    span: [
      ...(baseAttributes.span ?? []),
      ['className', SAFE_CLASS_PATTERN],
    ],
    div: [
      ...(baseAttributes.div ?? []),
      ['className', SAFE_CLASS_PATTERN],
    ],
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

/**
 * 流式响应里，Markdown 图片语法会分多次到达。
 * 例如 `![云海](https://...` 还没闭合时，Markdown 会把它当普通文本，
 * 用户就会短暂看到图片 URL。这里只扣住最后一个尚未闭合的图片标记，
 * 等完整地址到达后再一次性交给 Markdown 渲染。
 */
export function stabilizeStreamingMarkdown(
  source: string,
  streaming = false,
): string {
  if (!streaming) return source

  if (source.includes('![')) {
    const imageStart = source.lastIndexOf('![')
    if (imageStart >= 0) {
      const candidate = source.slice(imageStart)
      const completeImage =
        /^!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\)/
      if (!completeImage.test(candidate)) {
        return source.slice(0, imageStart).trimEnd()
      }
    }
  }

  // 没有 Markdown 包装的图片地址也会逐段到达。若最后一行以图片路径开头，
  // 但扩展名还没到，先隐藏整行，避免用户看到半截 URL。
  const lines = source.split('\n')
  const lastLine = lines[lines.length - 1] ?? ''
  const pathPrefix =
    /^[ \t]*(?:(?:图片|图像|照片)(?:路径|地址)?[ \t]*[:：][ \t]*)?(?:(?:\.?\/)?attach\/|https?:\/\/)/i
  const completePath =
    /\.(?:png|jpe?g|webp|gif|bmp|avif)(?:[?#][^\s<>()"']*)?[ \t]*$/i
  if (pathPrefix.test(lastLine) && !completePath.test(lastLine)) {
    lines.pop()
    return lines.join('\n').trimEnd()
  }

  return source
}

/**
 * 把模型偶尔返回的“仅含图片地址的一行文本”转成标准 Markdown 图片。
 * 只处理整行地址，避免把普通文章正文中的链接误识别成图片。
 */
export function normalizeStandaloneImageMarkdown(source: string): string {
  return source.replace(
    /^[ \t]*(?:(?:图片|图像|照片)(?:路径|地址)?[ \t]*[:：][ \t]*)?(((?:\.?\/)?attach\/|https?:\/\/)[^\s<>()"']+\.(?:png|jpe?g|webp|gif|bmp|avif)(?:[?#][^\s<>()"']*)?)[ \t]*$/gim,
    (_match, url: string) => `![图片](${url})`,
  )
}
