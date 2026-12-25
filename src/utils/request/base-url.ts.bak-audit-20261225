const WEB_API_BASE_URL = '/Api'
const DESKTOP_API_BASE_URL =
  import.meta.env.VITE_DESKTOP_API_BASE_URL?.trim().replace(/\/+$/, '') ||
  'https://0i0.com.cn:8088/Api'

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
