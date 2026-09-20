/**
 * 将图片/附件路径统一转换为可访问的 URL。
 *
 * 处理规则：
 * - blob: / data: / http(s): / file: 完整地址原样返回（本地预览、外链无需走 /attach 代理）
 * - 已带 /attach 前缀：再补一层 /attach（dev 代理会剥掉一层，后端通过 /attach 提供静态文件）
 * - attach/ 或相对路径：统一补成 /attach/xxx
 *
 * 本地开发环境通过 VITE_ATTACH_BASE_URL 指定附件服务地址，
 * 例如 http://localhost:8091，最终拼成 http://localhost:8091/attach/xxx。
 */
export function attachUrl(raw: string): string {
  if (!raw) return ''
  if (/^(blob:|data:|https?:|file:)/i.test(raw)) return raw
  const base = (import.meta.env.VITE_ATTACH_BASE_URL ?? '').replace(/\/$/, '')
  let path = ''
  if (raw.startsWith('/attach/attach')) path = raw
  else if (raw.startsWith('/attach')) path = `/attach${raw}`
  else if (raw.startsWith('attach/')) path = `/attach/${raw}`
  else path = `/attach/${raw}`
  return base ? `${base}${path}` : path
}
