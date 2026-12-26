import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, MessageSquareText, PenTool, ShieldCheck } from 'lucide-react'
import LoginForm from './components/LoginForm'
import RegisterForm from './components/RegisterForm'
import ForgotForm from './components/ForgotForm'
import ThirdPartyLogin from './components/ThirdPartyLogin'
import OAuthDialog from './components/OAuthDialog'
import ProfileSetupDialog, {
  type ProfileSetupValues,
} from './components/ProfileSetupDialog'
import type { AuthSuccessOptions, FormCallbacks, FormMode } from './components/types'
import type { SessionUser } from './components/types'
import { useAuthStore } from '@/stores/authStore'
import { updateProfile } from '@/services/api/client-user'
import { BRAND, OAUTH_PROVIDERS, type OAuthProviderConfig } from './data'
import type { OAuthProviderId } from '@/services/auth'

import { message } from '@/components/ui/message'
import logoIcon from '@/assets/logo/icon.png'


export function getSessionUser(): SessionUser | null {
  return useAuthStore.getState().user
}

export default function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const authExpired = searchParams.get('reason') === 'auth-expired'
  const [mode, setMode] = useState<FormMode>('login')
  const [oauthProvider, setOauthProvider] = useState<OAuthProviderConfig | null>(null)
  const [profileSetupOpen, setProfileSetupOpen] = useState(false)
  const [profileSubmitting, setProfileSubmitting] = useState(false)
  const [profileError, setProfileError] = useState('')

  const handleSuccess = useCallback(
    (text: string, user?: SessionUser, options?: AuthSuccessOptions) => {
      if (user) {
        useAuthStore.getState().setSession(user)
        void useAuthStore.getState().fetchUserInfo()
      }
      message.success(text)
      if (options?.showProfileSetup) {
        setProfileError('')
        setProfileSetupOpen(true)
        return
      }
      setTimeout(() => navigate('/'), 1100)
    },
    [navigate],
  )

  const handleProfileConfirm = useCallback(
    async (values: ProfileSetupValues) => {
      setProfileSubmitting(true)
      setProfileError('')
      try {
        const result = await updateProfile(values)
        if (result.status !== 200) {
          setProfileError(result.info || '资料保存失败，请稍后重试')
          return
        }
        useAuthStore.getState().applyUserProfile(result.data)
        message.success('资料已保存')
        setProfileSetupOpen(false)
        navigate('/', { replace: true })
      } catch {
        setProfileError('资料保存失败，请稍后重试')
      } finally {
        setProfileSubmitting(false)
      }
    },
    [navigate],
  )

  const handleProfileSkip = useCallback(() => {
    setProfileSetupOpen(false)
    navigate('/', { replace: true })
  }, [navigate])

  const handleError = useCallback(
    (text: string) => {
      message.error(text)
    },
    [],
  )

  const handleBack = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back()
      return
    }
    navigate('/')
  }, [navigate])

  const callbacks: FormCallbacks = {
    onSwitch: (m) => setMode(m),
    onSuccess: handleSuccess,
    onError: handleError,
    onOAuthStart: (id: OAuthProviderId) => {
      setOauthProvider(OAUTH_PROVIDERS.find((p) => p.id === id) ?? null)
    },
  }

  return (
    <div className="auth-page">
      <aside className="auth-brand-panel">
        <div className="auth-brand-lockup">
          <span className="auth-brand-logo">
            <img src={logoIcon} alt="" />
          </span>
          <div>
            <strong>{BRAND.name}</strong>
            <span>AI dialogue workspace</span>
          </div>
        </div>

        <div className="auth-brand-copy">
          <p>Create · Converse · Continue</p>
          <h1>让角色、剧情和创作留在同一个工作区。</h1>
          <span>{BRAND.slogan}。从一句对白开始，也可以从一张参考图或一段未完成的故事继续。</span>
        </div>

        <div className="auth-feature-list">
          {[
            { icon: MessageSquareText, title: '连续对话', desc: '角色上下文与历史记录' },
            { icon: PenTool, title: '创作空间', desc: '剧情、技能与图片生成' },
            { icon: ShieldCheck, title: '本地会话', desc: '登录状态安全保存在客户端' },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="auth-feature">
              <Icon className="mb-2 size-4 text-(--color-accent)" />
              <strong>{title}</strong>
              <span>{desc}</span>
            </div>
          ))}
        </div>
      </aside>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <div className="auth-mobile-logo auth-brand-lockup">
            <span className="auth-brand-logo">
              <img src={logoIcon} alt="" />
            </span>
            <div>
              <strong>{BRAND.name}</strong>
              <span>AI dialogue workspace</span>
            </div>
          </div>

          <button type="button" onClick={handleBack} className="auth-back">
            <ArrowLeft className="size-3.5" />
            返回工作台
          </button>

          <div>
            <p className="workspace-page-kicker">Account access</p>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-(--color-text-primary)">
              {mode === 'login' ? '欢迎回来' : mode === 'register' ? '创建工作区账户' : '重置访问密码'}
            </h1>
            <p className="mt-2 text-[11px] leading-relaxed text-(--color-text-secondary)">
              {BRAND.tagline}
            </p>
          </div>

          <div className="auth-mode-tabs mt-7">
            {(
              [
                { key: 'login', label: '登录' },
                { key: 'register', label: '注册' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMode(tab.key)}
                data-active={mode === tab.key ? 'true' : 'false'}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {authExpired && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
            >
              登录已失效，请重新登录
            </div>
          )}

          <div key={mode} className="animate-form-enter">
            {mode === 'login' && <LoginForm callbacks={callbacks} />}
            {mode === 'register' && <RegisterForm callbacks={callbacks} />}
            {mode === 'forgot' && <ForgotForm callbacks={callbacks} />}
          </div>

          {mode !== 'forgot' && <ThirdPartyLogin callbacks={callbacks} />}

          <p className="mt-6 text-center text-[10px] leading-relaxed text-(--color-text-secondary)">
            登录 / 注册即代表你已阅读并同意
            <span className="text-(--color-accent)">《用户协议》</span>与
            <span className="text-(--color-accent)">《隐私政策》</span>
          </p>
        </div>
      </section>

      <OAuthDialog
        provider={oauthProvider}
        onClose={() => setOauthProvider(null)}
        onSuccess={handleSuccess}
        onError={handleError}
      />

      {profileSetupOpen && (
        <ProfileSetupDialog
          submitting={profileSubmitting}
          error={profileError}
          onErrorChange={setProfileError}
          onConfirm={(values) => void handleProfileConfirm(values)}
          onSkip={handleProfileSkip}
        />
      )}
    </div>
  )
}
