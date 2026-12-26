const WEB_API_BASE_URL = '/Api'
// 漏配 env 不静默连生产：开发回退本地后端，生产构建必须显式配置。
const DESKTOP_API_BASE_URL =
  import.meta.env.VITE_DESKTOP_API_BASE_URL?.trim().replace(/\/+$/, '') ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8002/Api' : '')

/**
 * Web 构建使用同源 /Api，由 Nginx 代理到后端。
 * Electron 通过 file:// 加载页面，相对地址会落到本地文件，因此需要还原为正式域名。
 */
export function resolveApiBaseURL(value = import.meta.env.VITE_API_BASE_URL): string {
  const configured = value?.trim().replace(/\/+$/, '')
  if (configured && configured !== WEB_API_BASE_URL) {
    return configured
  }

  const isHttpPage =
    typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)
  return isHttpPage ? WEB_API_BASE_URL : DESKTOP_API_BASE_URL
}

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** host 是否指向本机（127.0.0.1 / localhost / ::1） */
export function isLocalHostname(hostname: string | null | undefined): boolean {
  return LOCAL_HOSTNAMES.has(String(hostname ?? '').trim().toLowerCase())
}

/**
 * 某个 API base 是否指向本地后端。相对路径（如同源 `/Api`）本身不说明
 * 后端在哪，返回 false。
 */
export function isLocalApiBaseURL(value: string | null | undefined): boolean {
  const raw = String(value ?? '').trim()
  if (!raw) return false
  try {
    return isLocalHostname(new URL(raw).hostname)
  } catch {
    return false
  }
}

