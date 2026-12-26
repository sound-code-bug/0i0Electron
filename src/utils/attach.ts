/**
 * 将图片/附件路径统一转换为可访问的 URL。
 *
 * 处理规则：
 * - blob: / data: / http(s): / file: 完整地址原样返回（本地预览、外链无需走 /attach 代理）
 * - attach/、/attach/、avatar/ 等路径统一为 /attach/xxx
 * - 历史上生成的 /attach/attach/xxx 会折叠为 /attach/xxx
 *
 * 本地开发环境通过 VITE_ATTACH_BASE_URL 指定附件服务地址，
 * 例如 http://localhost:8091，最终拼成 http://localhost:8091/attach/xxx。
 */
export function normalizeAttachPath(raw: string): string {
  const value = raw.trim()
  if (!value) return ''

  const suffixIndex = value.search(/[?#]/)
  const pathname = suffixIndex === -1 ? value : value.slice(0, suffixIndex)
  const suffix = suffixIndex === -1 ? '' : value.slice(suffixIndex)
  const normalized = pathname
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^(?:attach\/)+/i, '')
    .replace(/^\/+/, '')

  return normalized ? `/attach/${normalized}${suffix}` : '/attach'
}

function normalizeAbsoluteAttachUrl(raw: string): string {
  try {
    const url = new URL(raw)
    if (!/^\/attach(?:\/|$)/i.test(url.pathname)) return raw
    url.pathname = url.pathname.replace(/^\/attach(?:\/attach)+(?=\/|$)/i, '/attach')
    // 443 已改为官网静态站，不再提供 /attach；历史绝对地址改走 Laravel 附件端口。
    if (url.hostname === '0i0.com.cn' && !url.port) {
      url.protocol = 'https:'
      url.port = '8088'
    }
    return url.toString()
  } catch {
    return raw
  }
}

export function attachUrl(raw: string): string {
  if (!raw) return ''
  if (/^(blob:|data:|file:)/i.test(raw)) return raw
  if (/^https?:/i.test(raw)) return normalizeAbsoluteAttachUrl(raw)
  // 内置图标位于打包资源的 /icons 下，不属于附件服务，直接走同源静态资源。
  if (/^\/?icons\//i.test(raw)) return raw.startsWith('/') ? raw : `/${raw}`

  const configuredBase = (import.meta.env.VITE_ATTACH_BASE_URL ?? '').replace(/\/$/, '')
  const base =
    configuredBase === 'https://0i0.com.cn' || configuredBase === 'http://0i0.com.cn'
      ? 'https://0i0.com.cn:8088'
      : configuredBase
  const path = normalizeAttachPath(raw)
  return base ? `${base}${path}` : path
}

/** 图片去重用的规范标识：同一 attach 路径不因绝对域名/相对地址而重复。 */
export function attachIdentity(raw: string): string {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  if (/^(blob:|data:|file:)/i.test(value)) return value
  if (/^https?:/i.test(value)) {
    try {
      const url = new URL(value)
      if (/^\/(?:attach\/)+/i.test(url.pathname)) {
        return normalizeAttachPath(url.pathname)
      }
    } catch {
      // Keep malformed external URLs unchanged.
    }
    return value
  }
  return normalizeAttachPath(value)
}
