import type { DemoUser, OAuthProviderId } from '@/services/auth'

export type FormMode = 'login' | 'register' | 'forgot'

/** 统一会话用户类型：兼容后端 API（登录仅返回 token）与本地模拟 */
export type SessionUser = ({ token: string } & { _source: 'api' }) | (DemoUser & { _source: 'local' })

export interface AuthSuccessOptions {
  /** 注册后首次进入工作区时，引导用户完善昵称和性别 */
  showProfileSetup?: boolean
}

export interface FormCallbacks {
  onSwitch: (mode: FormMode) => void
  onSuccess: (message: string, user?: SessionUser, options?: AuthSuccessOptions) => void
  onError: (message: string) => void
  onOAuthStart: (provider: OAuthProviderId) => void
}
