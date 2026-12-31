import { useEffect, useRef, useState } from 'react'
import { Loader2, Lock, ShieldCheck, Smartphone } from 'lucide-react'
import Field, { PasswordToggle } from './Field'
import type { FormCallbacks } from './types'
import { checkPasswordStrength, getAccountType, isValidAccount } from '@/services/auth'
import { register as apiRegister, getCaptcha, type CaptchaResult } from '@/services/api/client-auth'

import { Button } from '@/components/ui/button'

interface Props {
  callbacks: FormCallbacks
}

const STRENGTH_COLORS = ['#ef4444', '#f59e0b', '#22c67d', '#16a34a']

/** 账号注册表单（后端 API） */
export default function RegisterForm({ callbacks }: Props) {
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const [captchaCode, setCaptchaCode] = useState('')
  const [captcha, setCaptcha] = useState<CaptchaResult['data'] | null>(null)
  const captchaRef = useRef(false)

  const accountValid = isValidAccount(account)
  const channel: 'sms' | 'email' = getAccountType(account) === 'email' ? 'email' : 'sms'
  const strength = password ? checkPasswordStrength(password) : null

  const setError = (key: string, message: string) =>
    setErrors((prev) => ({ ...prev, [key]: message }))

  /** 加载验证码 */
  const refreshCaptcha = async () => {
    try {
      const res = await getCaptcha()
      if (res.status === 200 && res.data) {
        setCaptcha(res.data)
      }
    } catch {
      /* 验证码加载失败不影响表单 */
    }
  }

  useEffect(() => {
    if (!captchaRef.current) {
      captchaRef.current = true
      void refreshCaptcha()
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!isValidAccount(account)) {
      next.account = channel === 'sms' ? '请输入正确的 11 位手机号' : '请输入正确的邮箱地址'
    }
    if (password && strength && strength.score < 3) next.password = strength.message
    if (!password) next.password = '请设置登录密码'
    if (!confirmPassword) {
      next.confirmPassword = '请再次输入密码'
    } else if (confirmPassword !== password) {
      next.confirmPassword = '两次输入的密码不一致'
    }
    if (!captchaCode.trim()) next.captcha = '请输入验证码'
    setErrors(next)
    if (Object.keys(next).length > 0 || submitting) return

    setSubmitting(true)
    try {
      const result = await apiRegister({
        username: account,
        password,
        confirm_password: confirmPassword,
        uuid: captcha?.captchaUuid ?? '',
        code: captchaCode,
      })
      if (result.status === 200) {
        callbacks.onSuccess(
          result.info || '注册成功',
          { ...result.data, _source: 'api' },
          { showProfileSetup: true },
        )
      } else {
        callbacks.onError(result.info || '注册失败')
        void refreshCaptcha()
        setCaptchaCode('')
      }
    } catch {
      callbacks.onError('网络异常，注册失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <Field
        label="手机号 / 邮箱"
        value={account}
        onChange={(v) => {
          setAccount(v)
          setErrors((p) => ({ ...p, account: '' }))
        }}
        placeholder="请输入手机号或邮箱"
        autoComplete="username"
        inputMode={channel === 'sms' ? 'tel' : 'email'}
        leftIcon={<Smartphone className="size-4" />}
        error={errors.account}
      />

      <div>
        <Field
          label="设置密码"
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(v) => {
            setPassword(v)
            setErrors((p) => ({ ...p, password: '' }))
          }}
          placeholder="8 位以上，建议大小写字母 + 数字 + 特殊字符"
          autoComplete="new-password"
          leftIcon={<Lock className="size-4" />}
          error={errors.password}
          rightSlot={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        />
        {password && strength && (
          <div className="mt-2">
            <div className="flex gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="h-1 flex-1 rounded-full transition-colors"
                  style={{
                    backgroundColor: i < strength.score ? STRENGTH_COLORS[Math.min(strength.score, 4) - 1] : 'var(--color-border)',
                  }}
                />
              ))}
            </div>
            <p className="mt-1 text-xs text-(--color-text-secondary)">{strength.message}</p>
          </div>
        )}
      </div>

      <Field
        label="确认密码"
        type={showConfirmPassword ? 'text' : 'password'}
        value={confirmPassword}
        onChange={(v) => {
          setConfirmPassword(v)
          setErrors((p) => ({ ...p, confirmPassword: '' }))
        }}
        placeholder="请再次输入密码"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.confirmPassword}
        rightSlot={
          <PasswordToggle visible={showConfirmPassword} onToggle={() => setShowConfirmPassword((v) => !v)} />
        }
      />

      {/* 图形验证码 */}
      <div className="flex items-end gap-3 justify-between">
        <Field
          label="验证码"
          value={captchaCode}
          onChange={(v) => {
            setCaptchaCode(v)
            setErrors((p) => ({ ...p, captcha: '' }))
          }}
          placeholder="请输入验证码"
          autoComplete="off"
          maxLength={4}
          leftIcon={<ShieldCheck className="size-4" />}
          error={errors.captcha}
        />


        {captcha?.captchaUrl ? (
          <button
            type="button"
            onClick={() => void refreshCaptcha()}
            className="mb-0.5 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-(--color-border) transition-opacity hover:opacity-80"
            title="点击刷新验证码"
          >
            <img src={captcha.captchaUrl} alt="验证码" className="h-10 w-24 object-cover" />
          </button>
        ) : (
          <div className="mb-0.5 flex h-10 w-24 shrink-0 items-center justify-center rounded-lg border border-(--color-border) bg-(--color-bg-primary) text-xs text-(--color-text-secondary)">
            加载中…
          </div>
        )}
      </div>

      <Button
        type="submit"
        disabled={submitting}
        className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-(--color-accent-strong) text-sm font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover) active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting && <Loader2 className="size-4 animate-spin" />}
        {submitting ? '注册中…' : '注 册'}
      </Button>

      <p className="flex items-center justify-center gap-1 text-[13px] text-(--color-text-secondary)">
        已有账号？
        <Button
          type="button"
          onClick={() => callbacks.onSwitch('login')}
          className="font-medium text-(--color-accent-text) transition-opacity hover:opacity-80"
        >
          直接登录
        </Button>
      </p>
    </form>
  )
}
