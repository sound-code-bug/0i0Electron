/** 随聊天请求上报的最小客户端事实，不包含本地地址或凭据。 */
export interface ClientRuntimeContext {
  name: '0i0'
  kind: 'electron' | 'web'
  platform: string
  capabilities: {
    desktop_tools: boolean
    browser_tools: boolean
    terminal: boolean
    camera: boolean
  }
}

/** 采集当前客户端能力，供后端在系统提示里描述可用工具。 */
export function getClientRuntimeContext(): ClientRuntimeContext {
  return {
    name: '0i0',
    kind:
      typeof window !== 'undefined' && window.ipcRenderer ? 'electron' : 'web',
    platform:
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent
        : 'unknown',
    capabilities: {
      desktop_tools:
        typeof window !== 'undefined' && Boolean(window.desktopTools),
      browser_tools:
        typeof window !== 'undefined' && Boolean(window.browserView),
      terminal: typeof window !== 'undefined' && Boolean(window.terminalTools),
      camera:
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices?.getUserMedia),
    },
  }
}
