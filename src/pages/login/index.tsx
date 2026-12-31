import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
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
    <div className="flex min-h-full flex-col overflow-y-auto bg-(--color-bg-primary) text-(--color-text-primary)">
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-6 py-12">
        <button
          type="button"
          onClick={handleBack}
          className="mb-8 inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-(--color-text-secondary) transition-colors hover:bg-(--color-surface-muted) hover:text-(--color-text-primary)"
        >
          <ArrowLeft className="size-3.5" />
          返回工作台
        </button>

        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary)">
            <img src={logoIcon} alt="" className="size-7 object-contain" />
          </span>
          <div className="min-w-0">
            <strong className="block truncate text-[15px] font-semibold">{BRAND.name}</strong>
            <span className="block truncate text-[12px] text-(--color-text-secondary)">{BRAND.tagline}</span>
          </div>
        </div>

        <h1 className="mt-8 text-[22px] font-semibold tracking-[-0.02em]">
          {mode === 'login' ? '欢迎回来' : mode === 'register' ? '创建账户' : '重置密码'}
        </h1>

        <div className="mt-6 rounded-2xl border border-(--color-border)/70 bg-(--color-bg-secondary) p-6 sm:p-7">
          <div
            role="tablist"
            aria-label="登录或注册"
            className="mb-6 flex gap-0.5 rounded-xl bg-(--color-surface-muted)/80 p-1"
          >
            {(
              [
                { key: 'login', label: '登录' },
                { key: 'register', label: '注册' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={mode === tab.key}
                onClick={() => setMode(tab.key)}
                className={
                  'h-9 flex-1 cursor-pointer rounded-lg text-[13px] transition-colors ' +
                  (mode === tab.key
                    ? 'bg-(--color-bg-secondary) font-medium text-(--color-text-primary) shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)')
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {authExpired && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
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
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-(--color-text-secondary)">
          登录 / 注册即代表你已阅读并同意
          <span className="text-(--color-accent-text)">《用户协议》</span>与
          <span className="text-(--color-accent-text)">《隐私政策》</span>
        </p>
      </main>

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
