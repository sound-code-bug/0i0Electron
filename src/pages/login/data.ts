import type { CSSProperties, ComponentType } from 'react'
import { MessageCircle } from 'lucide-react'
import GoogleIcon from '@/components/GoogleIcon'
import type { OAuthProviderId } from '@/services/auth'

/**
 * OAuth 2.0 第三方平台配置。
 * 采用标准「授权码模式（Authorization Code）」：
 *  1. 前端拼接授权端点（含 client_id / redirect_uri / response_type=code / scope / state）
 *  2. 用户授权后回调 redirect_uri 携带 code + state
 *  3. 服务端使用 code 换取 access_token，并请求用户信息接口
 *  4. 前端校验 state 防 CSRF，随后进入账号绑定 / 登录流程
 */
export interface OAuthProviderConfig {
  id: OAuthProviderId
  name: string
  /** 品牌图标 */
  icon: ComponentType<{ className?: string; style?: CSSProperties }>
  /** 品牌色（按钮 / 图标） */
  color: string
  /** 授权端点构造（Authorization Request） */
  authorizeUrl: (opts: { clientId: string; redirectUri: string; state: string }) => string
  /** 授权码模式响应类型 */
  responseType: 'code'
  /** Google Identity Services 使用弹窗授权，无需配置 redirectUri */
  authMode?: 'redirect' | 'google-identity'
}

export const OAUTH_PROVIDERS: OAuthProviderConfig[] = [
  // {
  //   id: 'wechat',
  //   name: '微信登录',
  //   icon: MessageCircle,
  //   color: '#07c160',
  //   responseType: 'code',
  //   authorizeUrl: ({ clientId, redirectUri, state }) =>
  //     `https://open.weixin.qq.com/connect/qrconnect?appid=${encodeURIComponent(
  //       clientId,
  //     )}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=snsapi_login&state=${encodeURIComponent(
  //       state,
  //     )}#wechat_redirect`,
  // },
  {
    id: 'google',
    name: 'Google 登录',
    icon: GoogleIcon,
    color: '#4285f4',
    responseType: 'code',
    authMode: 'google-identity',
    authorizeUrl: ({ clientId, redirectUri, state }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
        clientId,
      )}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(
        'openid email profile',
      )}&state=${encodeURIComponent(state)}`,
  },
]

/**
 * 应用凭证。
 * - 真实上线：填入开放平台申请的 clientId 与回调地址，并实现服务端 code 换 token。
 * - 留空（默认）：前端自动进入「模拟授权」演示模式，完整跑通授权 → 回调 → 绑定 → 登录流程。
 */
export const OAUTH_CREDENTIALS: Record<OAuthProviderId, { clientId: string; redirectUri: string }> = {
  wechat: { clientId: '', redirectUri: '' },
  google: {
    clientId:
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      '114299326985-97luutcbg1n8idcr55nrtjfr775mnvln.apps.googleusercontent.com',
    redirectUri: '',
  },
}

/** 判断某平台是否已配置真实凭证 */
export function isOAuthConfigured(id: OAuthProviderId): boolean {
  const c = OAUTH_CREDENTIALS[id]
  if (!c?.clientId) return false
  return id === 'google' ? true : Boolean(c.redirectUri)
}

/** 构造某平台的授权跳转 URL（未配置凭证时返回 null，走演示模式） */
export function buildOAuthAuthorizeUrl(id: OAuthProviderId, state: string): string | null {
  const config = OAUTH_PROVIDERS.find((p) => p.id === id)
  const cred = OAUTH_CREDENTIALS[id]
  if (!config || !cred || !cred.clientId || !cred.redirectUri) return null
  return config.authorizeUrl({ clientId: cred.clientId, redirectUri: cred.redirectUri, state })
}

/** 登录页品牌文案 */
export const BRAND = {
  name: '0i0',
  slogan: 'AI 剧情对话平台',
  tagline: '与角色畅聊，开启属于你的剧情世界',
  features: [
    { title: '海量角色', desc: '数百位原创角色，等你来解锁' },
    { title: '沉浸剧情', desc: '多分支剧情走向，每一次选择都改变结局' },
    { title: '多端同步', desc: '桌面 / 移动 / 平板，随时继续你的故事' },
  ],
}
