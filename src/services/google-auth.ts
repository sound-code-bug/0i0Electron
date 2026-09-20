const GIS_SCRIPT_ID = 'google-identity-services'
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

interface GoogleTokenResponse {
  access_token?: string
  id_token?: string
  error?: string
  error_description?: string
}

interface GoogleTokenClient {
  requestAccessToken(options?: { prompt?: string }): void
}

interface GoogleAccountsOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    ux_mode?: 'popup' | 'redirect'
    callback: (response: GoogleTokenResponse) => void
    error_callback?: (error: unknown) => void
  }): GoogleTokenClient
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: GoogleAccountsOAuth2
      }
    }
  }
}

export class GoogleAuthCancelledError extends Error {
  constructor() {
    super('Google 登录已取消')
    this.name = 'GoogleAuthCancelledError'
  }
}

let scriptLoadPromise: Promise<void> | null = null

function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve()
  if (scriptLoadPromise) return scriptLoadPromise

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(GIS_SCRIPT_ID) as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener(
        'load',
        () => {
          if (window.google?.accounts.oauth2) resolve()
          else reject(new Error('Google 登录服务初始化失败'))
        },
        { once: true },
      )
      existing.addEventListener('error', () => reject(new Error('Google 登录服务加载失败')), {
        once: true,
      })
      return
    }

    const script = document.createElement('script')
    script.id = GIS_SCRIPT_ID
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.google?.accounts.oauth2) resolve()
      else reject(new Error('Google 登录服务初始化失败'))
    }
    script.onerror = () => reject(new Error('Google 登录服务加载失败'))
    document.head.appendChild(script)
  }).catch((error) => {
    scriptLoadPromise = null
    throw error
  })

  return scriptLoadPromise
}

function isCancelledCode(code: string): boolean {
  return ['access_denied', 'popup_closed_by_user', 'user_cancel'].includes(code)
}

function getGoogleErrorMessage(code: string, description?: string): Error {
  if (code === 'origin_mismatch') {
    const origin =
      typeof window !== 'undefined' && window.location.protocol !== 'file:'
        ? window.location.origin
        : '当前应用地址'
    return new Error(
      `Google 未授权当前来源。请将 ${origin} 添加到 Google Cloud Console 的“已授权的 JavaScript 来源”后重试`,
    )
  }
  return new Error(description || 'Google 授权失败')
}

function requestGoogleCredential(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts.oauth2
    if (!oauth2) {
      reject(new Error('Google 登录服务未就绪'))
      return
    }

    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: (response) => {
        if (response.id_token) {
          resolve(response.id_token)
          return
        }
        const code = response.error || ''
        reject(
          isCancelledCode(code)
            ? new GoogleAuthCancelledError()
            : getGoogleErrorMessage(code, response.error_description),
        )
      },
      error_callback: (error) => {
        const type =
          typeof error === 'object' && error !== null && 'type' in error
            ? String((error as { type?: unknown }).type || '')
            : ''
        reject(
          isCancelledCode(type)
            ? new GoogleAuthCancelledError()
            : "",
        )
      },
    })

    client.requestAccessToken({ prompt: 'select_account' })
  })
}

/** 打开 Google 官方登录窗口并返回由后端校验的 ID Token */
export async function authorizeWithGoogle(clientId: string): Promise<string> {
  await preloadGoogleIdentityServices()
  return requestGoogleCredential(clientId)
}

/** 提前加载 Google Identity Services，确保点击登录时可以直接打开授权窗口 */
export function preloadGoogleIdentityServices(): Promise<void> {
  return loadGoogleIdentityServices()
}
