import { useState } from 'react'
import { ArrowLeft, Loader2, Lock, ShieldCheck, Smartphone } from 'lucide-react'
import Field, { PasswordToggle } from './Field'
import { useCountdown } from './useCountdown'
import type { FormCallbacks } from './types'
import {
  checkPasswordStrength,
  getAccountType,
  isValidAccount,
  isValidCode,
  maskAccount,
  requestVerifyCode,
  resetPassword,
} from '@/services/auth'

interface Props {
  callbacks: FormCallbacks
}

/** 忘记密码：验证账号 → 验证码 → 重置新密码 */
export default function ForgotForm({ callbacks }: Props) {
  const [account, setAccount] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [cooldown, startCooldown] = useCountdown()

  const accountValid = isValidAccount(account)
  const channel: 'sms' | 'email' = getAccountType(account) === 'email' ? 'email' : 'sms'
  const strength = newPassword ? checkPasswordStrength(newPassword) : null

  const handleSendCode = async () => {
    if (!isValidAccount(account)) {
      setErrors((p) => ({ ...p, account: channel === 'sms' ? '请输入正确的 11 位手机号' : '请输入正确的邮箱地址' }))
      return
    }
    setErrors((p) => ({ ...p, account: '' }))
    setSending(true)
    const result = await requestVerifyCode(account, channel)
    setSending(false)
    if (result.ok) {
      startCooldown(60)
      callbacks.onSuccess(`验证码已发送至${maskAccount(account)}${result.devCode ? `（演示验证码：${result.devCode}）` : ''}`)
    } else {
      callbacks.onError(result.message)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!isValidAccount(account)) next.account = channel === 'sms' ? '请输入正确的 11 位手机号' : '请输入正确的邮箱地址'
    if (!isValidCode(code)) next.code = '请输入 6 位数字验证码'
    if (newPassword && strength && strength.score < 3) next.password = strength.message
    if (!newPassword) next.password = '请设置新密码'
    setErrors(next)
    if (Object.keys(next).length > 0 || submitting) return

    setSubmitting(true)
    const result = await resetPassword({ account, code, newPassword })
    setSubmitting(false)
    if (result.ok) {
      callbacks.onSuccess(result.message)
      callbacks.onSwitch('login')
    } else {
      callbacks.onError(result.message)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <button
        type="button"
        onClick={() => callbacks.onSwitch('login')}
        className="mb-1 flex items-center gap-1 text-xs text-(--color-text-secondary) transition-colors hover:text-(--color-accent-text)"
      >
        <ArrowLeft className="size-3.5" />
        返回登录
      </button>

      <p className="text-[13px] leading-relaxed text-(--color-text-secondary)">
        输入注册时使用的手机号或邮箱，我们将发送验证码帮助你重置密码。
      </p>

      <Field
        label="手机号 / 邮箱"
        value={account}
        onChange={(v) => {
          setAccount(v)
          setErrors((p) => ({ ...p, account: '', code: '' }))
        }}
        placeholder="请输入注册时的手机号或邮箱"
        autoComplete="username"
        leftIcon={<Smartphone className="size-4" />}
        error={errors.account}
      />

      <Field
        label="验证码"
        value={code}
        onChange={(v) => {
          setCode(v.replace(/\D/g, '').slice(0, 6))
          setErrors((p) => ({ ...p, code: '' }))
        }}
        placeholder="请输入 6 位验证码"
        autoComplete="one-time-code"
        inputMode="numeric"
        maxLength={6}
        leftIcon={<ShieldCheck className="size-4" />}
        error={errors.code}
        rightSlot={
          <button
            type="button"
            onClick={handleSendCode}
            disabled={sending || cooldown > 0 || !accountValid}
            className="rounded-lg px-2 py-1.5 text-xs font-medium text-(--color-accent-text) transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? '发送中…' : cooldown > 0 ? `${cooldown}s 后重发` : '获取验证码'}
          </button>
        }
      />

      <Field
        label="新密码"
        type={showPassword ? 'text' : 'password'}
        value={newPassword}
        onChange={(v) => {
          setNewPassword(v)
          setErrors((p) => ({ ...p, password: '' }))
        }}
        placeholder="8 位以上，建议大小写字母 + 数字 + 特殊字符"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.password}
        hint={strength ? strength.message : undefined}
        rightSlot={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
      />

      <button
        type="submit"
        disabled={submitting}
        className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-(--color-accent-strong) text-sm font-medium text-(--color-accent-fg) transition-colors hover:bg-(--color-accent-hover) active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting && <Loader2 className="size-4 animate-spin" />}
        {submitting ? '重置中…' : '重置密码'}
      </button>
    </form>
  )
}
