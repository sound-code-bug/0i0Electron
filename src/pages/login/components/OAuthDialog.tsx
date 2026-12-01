import { useEffect, useState } from 'react'
import { Loader2, ShieldCheck, UserRound } from 'lucide-react'
import Field, { PasswordToggle } from './Field'
import { OAUTH_CREDENTIALS, isOAuthConfigured, type OAuthProviderConfig } from '../data'
import type { AuthSuccessOptions, SessionUser } from './types'
import type { DemoUser, OAuthProfile } from '@/services/auth'
import { bindOAuthAccount, loginWithOAuth, simulateOAuthAuthorize } from '@/services/auth'
import { loginWithGoogle } from '@/services/api/client-auth'
import {
  authorizeWithGoogle,
  GoogleAuthCancelledError,
  preloadGoogleIdentityServices,
} from '@/services/google-auth'

interface Props {
  /** 当前发起授权的平台（null 表示关闭） */
  provider: OAuthProviderConfig | null
  onClose: () => void
  onSuccess: (message: string, user?: SessionUser, options?: AuthSuccessOptions) => void
  onError: (message: string) => void
}

type Stage = 'consent' | 'binding'

/**
 * OAuth 登录弹窗：
 * - Google 使用官方 Identity Services 弹窗，拿到 ID Token 后交给后端登录。
 * - 未配置真实凭证的平台继续使用本地模拟授权与绑定流程。
 */
export default function OAuthDialog({ provider, onClose, onSuccess, onError }: Props) {
  const [stage, setStage] = useState<Stage>('consent')
  const [authorizing, setAuthorizing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [profile, setProfile] = useState<OAuthProfile | null>(null)
  const useRealGoogle = Boolean(
    provider?.authMode === 'google-identity' && isOAuthConfigured(provider.id),
  )

  // 每次打开重置授权状态；真实 Google 登录提前加载官方脚本，避免弹窗被拦截。
  useEffect(() => {
    if (provider) {
      setStage('consent')
      setProfile(null)
      setAuthorizing(false)
      if (useRealGoogle) {
        void preloadGoogleIdentityServices().catch(() => {})
      }
    }
  }, [provider, useRealGoogle])

  if (!provider) return null

  const Icon = provider.icon

  /** 用户点击「同意授权」：真实 Google / 本地模拟授权 */
  const handleApprove = async () => {
    setAuthorizing(true)
    try {
      if (useRealGoogle) {
        const credential = await authorizeWithGoogle(OAUTH_CREDENTIALS.google.clientId)
        const result = await loginWithGoogle({ credential })
        if (result.status !== 200) {
          onError(result.info || 'Google 登录失败')
          return
        }

        const user: SessionUser = { token: result.data.token, _source: 'api' }
        onSuccess(result.info || '登录成功', user, {
          showProfileSetup: Boolean(result.data.is_new_user),
        })
        onClose()
        return
      }

      const p = await simulateOAuthAuthorize(provider.id, true)
      if (!p) {
        onError('授权已取消')
        onClose()
        return
      }
      setProfile(p)
      const result = await loginWithOAuth(p)
      if (result.ok) {
        const user: SessionUser = { ...(result.user as DemoUser), _source: 'local' }
        onSuccess(result.message, user)
        onClose()
      } else {
        // 未绑定 → 进入绑定流程
        setStage('binding')
      }
    } catch (err) {
      if (err instanceof GoogleAuthCancelledError) {
        onClose()
        return
      }
      onError(err instanceof Error ? err.message : '授权服务异常，请稍后重试')
    } finally {
      setAuthorizing(false)
    }
  }

  const handleCancel = () => {
    onClose()
  }

  return (
    <div
      className="fixed top-0 left-0 inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${provider.name}授权`}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel()
      }}
    >
      <div className="w-full max-w-sm animate-page-enter rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6 shadow-2xl">
        {stage === 'consent' ? (
          <ConsentStage
            provider={provider}
            Icon={Icon}
            realGoogle={useRealGoogle}
            authorizing={authorizing}
            onApprove={handleApprove}
            onCancel={handleCancel}
          />
        ) : (
          <BindingStage
            provider={provider}
            profile={profile}
            submitting={submitting}
            setSubmitting={setSubmitting}
            onSuccess={(msg, user) => {
              onSuccess(msg, user)
              onClose()
            }}
            onError={onError}
          />
        )}
      </div>
    </div>
  )
}

function ConsentStage({
  provider,
  Icon,
  realGoogle,
  authorizing,
  onApprove,
  onCancel,
}: {
  provider: OAuthProviderConfig
  Icon: OAuthProviderConfig['icon']
  realGoogle: boolean
  authorizing: boolean
  onApprove: () => void
  onCancel: () => void
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center text-center">
        <span
          className="flex size-14 items-center justify-center rounded-full"
          style={{ backgroundColor: `${provider.color}1a` }}
        >
          <Icon className="size-7" style={{ color: provider.color }} />
        </span>
        <h2 className="mt-3 text-lg font-semibold text-(--color-text-primary)">{provider.name}</h2>
        <p className="mt-1 text-[13px] text-(--color-text-secondary)">
          {realGoogle
            ? '将打开 Google 官方窗口，安全完成身份验证'
            : '请求授权「0i0 0i0」访问你的公开资料'}
        </p>
      </div>

      {/* 授权范围 */}
      <div className="space-y-2 rounded-xl bg-(--color-bg-primary) p-3.5">
        <p className="flex items-center gap-2 text-xs font-medium text-(--color-text-primary)">
          <ShieldCheck className="size-3.5 text-(--color-accent)" />
          将授权以下权限
        </p>
        <ul className="space-y-1 text-xs text-(--color-text-secondary)">
          <li>· 获取你的昵称与头像</li>
          <li>· 获取你的 OpenID（唯一标识）</li>
          <li>· 用于登录与账号绑定</li>
        </ul>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onApprove}
          disabled={authorizing}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: provider.color }}
        >
          {authorizing && <Loader2 className="size-4 animate-spin" />}
          {authorizing
            ? '授权处理中…'
            : realGoogle
              ? '使用 Google 账号继续'
              : '同意授权'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={authorizing}
          className="h-11 w-full rounded-xl border border-(--color-border) text-sm font-medium text-(--color-text-secondary) transition-colors hover:bg-(--color-bg-primary) disabled:opacity-50"
        >
          取消
        </button>
      </div>
    </div>
  )
}

function BindingStage({
  provider,
  profile,
  submitting,
  setSubmitting,
  onSuccess,
  onError,
}: {
  provider: OAuthProviderConfig
  profile: OAuthProfile | null
  submitting: boolean
  setSubmitting: (v: boolean) => void
  onSuccess: (message: string, user?: SessionUser) => void
  onError: (message: string) => void
}) {
  const [mode, setMode] = useState<'link' | 'create'>('link')
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  if (!profile) return null

  const handleBind = async () => {
    if (!account.trim()) {
      setError('请输入手机号、邮箱或用户名')
      return
    }
    if (mode === 'link' && !password) {
      setError('请输入密码以验证账号归属')
      return
    }
    setError('')
    setSubmitting(true)
    const result = await bindOAuthAccount({
      profile,
      account,
      password: mode === 'link' ? password : undefined,
      mode,
    })
    setSubmitting(false)
    if (result.ok) {
      const user: SessionUser = { ...(result.user as DemoUser), _source: 'local' }
      onSuccess(result.message, user)
    } else {
      setError(result.message)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-(--color-sidebar-hover)">
          <UserRound className="size-6 text-(--color-accent)" />
        </span>
        <h2 className="mt-2.5 text-lg font-semibold text-(--color-text-primary)">绑定账号</h2>
        <p className="mt-1 text-[13px] text-(--color-text-secondary)">
          「{profile.nickname}」通过{provider.name}授权，尚未绑定平台账号
        </p>
      </div>

      {/* 绑定方式切换 */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-(--color-bg-primary) p-1">
        {(
          [
            { key: 'link', label: '绑定已有账号' },
            { key: 'create', label: '创建新账号' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setMode(tab.key)
              setError('')
            }}
            className={`h-8 rounded-lg text-[13px] font-medium transition-colors ${
              mode === tab.key
                ? 'bg-(--color-bg-secondary) text-(--color-accent) shadow-sm'
                : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Field
        label={mode === 'link' ? '平台账号' : '手机号 / 邮箱 / 用户名'}
        value={account}
        onChange={(v) => {
          setAccount(v)
          setError('')
        }}
        placeholder={mode === 'link' ? '请输入已注册的手机号 / 邮箱 / 用户名' : '用于创建平台新账号'}
        autoComplete="username"
        error={error}
      />

      {mode === 'link' && (
        <Field
          label="密码"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(v) => {
            setPassword(v)
            setError('')
          }}
          placeholder="请输入密码验证账号归属"
          autoComplete="current-password"
          rightSlot={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        />
      )}

      <button
        type="button"
        onClick={handleBind}
        disabled={submitting}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-(--color-accent) text-sm font-semibold text-white transition-all hover:bg-(--color-accent-hover) active:translate-y-px disabled:opacity-60"
      >
        {submitting && <Loader2 className="size-4 animate-spin" />}
        {submitting ? '绑定中…' : mode === 'link' ? '完成绑定并登录' : '创建账号并登录'}
      </button>
    </div>
  )
}
