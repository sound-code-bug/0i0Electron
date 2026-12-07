import { PROVIDER_ICONS } from '../provider-icons'

interface ParsedIcon {
  viewBox: string
  inner: string
}

/** 同一个图标会被渲染很多次（列表里几十个卡片），解析结果缓存一份 */
const parsedCache = new Map<string, ParsedIcon>()

function parseIcon(svg: string): ParsedIcon {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 24 24'
  const inner = svg
    // 去掉外层 <svg> 和标题，只留 <path>/<defs>，交给下面的 <svg> 渲染
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .trim()

  return { viewBox, inner }
}

/**
 * 供应商图标。
 *
 * 彩色版（多数厂商）保留 svg 自带的填色，深浅主题都不用改；
 * 单色版（OpenAI、xAI、Ollama 这类品牌本身就是黑白标）用 currentColor，
 * 跟随父级 color，父级不指定时就是正文色。
 *
 * 没登记的供应商（用户自定义的那些）不画图标，退回调用方给的文字标记。
 */
export default function ProviderIcon({
  presetId,
  size = 18,
  fallback,
  className,
}: {
  presetId?: string
  size?: number
  /** 没有图标时显示的文字（一般是供应商名首字） */
  fallback?: string
  className?: string
}) {
  const asset = presetId ? PROVIDER_ICONS[presetId] : undefined

  if (!asset) {
    if (!fallback) return null
    return (
      <span
        className={className}
        style={{ fontSize: Math.max(10, Math.round(size * 0.66)), fontWeight: 700, lineHeight: 1 }}
        aria-hidden="true"
      >
        {fallback}
      </span>
    )
  }

  let parsed = parsedCache.get(presetId as string)
  if (!parsed) {
    parsed = parseIcon(asset.svg)
    parsedCache.set(presetId as string, parsed)
  }

  return (
    <svg
      viewBox={parsed.viewBox}
      width={size}
      height={size}
      // 彩色图标不给 fill，让内部 path 自己的颜色生效；单色图标统一吃 currentColor
      fill={asset.colored ? undefined : 'currentColor'}
      className={className}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: parsed.inner }}
    />
  )
}
