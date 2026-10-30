/** 随聊天请求上报的最小客户端事实，不包含本地地址或凭据。 */
export interface ClientRuntimeContext {
  name: '0i0'
  kind: 'electron' | 'web'
  platform: string
  local_time: string
  timezone: string
  utc_offset_minutes: number
  weekday: string
  capabilities: {
    desktop_tools: boolean
    browser_tools: boolean
    terminal: boolean
    camera: boolean
    voice?: boolean
  }
}

function localIsoString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const absolute = Math.abs(offset)
  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    'T',
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`,
  ].join('')
}

/** 采集当前客户端能力，供后端在系统提示里描述可用工具。 */
export function getClientRuntimeContext(): ClientRuntimeContext {
  const now = new Date()
  return {
    name: '0i0',
    kind:
      typeof window !== 'undefined' && window.ipcRenderer ? 'electron' : 'web',
    platform:
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent
        : 'unknown',
    local_time: localIsoString(now),
    timezone:
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    utc_offset_minutes: -now.getTimezoneOffset(),
    weekday:
      typeof Intl !== 'undefined'
        ? new Intl.DateTimeFormat('zh-CN', {
            weekday: 'long',
          }).format(now)
        : '',
    capabilities: {
      desktop_tools:
        typeof window !== 'undefined' && Boolean(window.desktopTools),
      browser_tools:
        typeof window !== 'undefined' && Boolean(window.browserView),
      terminal: typeof window !== 'undefined' && Boolean(window.terminalTools),
      camera:
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia),
      voice:
        typeof window !== 'undefined' &&
        typeof globalThis.Audio === 'function',
    },
  }
}
