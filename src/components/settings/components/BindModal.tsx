import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Loader2, X } from 'lucide-react'
import { bindMobile, bindEmail } from '@/services/api/client-user'
import { getCaptcha } from '@/services/api/client-auth'

/** 绑定弹窗：手机 / 邮箱共用 */
export default function BindModal({
  type,
  mode = 'bind',
  onClose,
  onSuccess,
  notify,
}: {
  type: 'mobile' | 'email'
  mode?: 'bind' | 'change'
  onClose: () => void
  onSuccess: () => void
  notify: (msg: string, type?: 'success' | 'error') => void
}) {
  const [value, setValue] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaUrl, setCaptchaUrl] = useState('')
  const [captchaUuid, setCaptchaUuid] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const mountedRef = useRef(true)

  // 加载验证码
  const loadCaptcha = async () => {
    try {
      const res = await getCaptcha()
      if (!mountedRef.current) return
      if (res.data) {
        setCaptchaUuid(res.data.captchaUuid)
        setCaptchaUrl(res.data.captchaUrl)
        console.log(res.data.captchaUrl);
      }
    } catch {
      if (!mountedRef.current) return
      notify('验证码加载失败', 'error')
    }
  }

  useEffect(() => {
    loadCaptcha()
    return () => {
      mountedRef.current = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async () => {
    const trimmed = value.trim()
    if (!trimmed) {
      notify(`${type === 'mobile' ? '手机号' : '邮箱'}不能为空`, 'error')
      return
    }
    if (!captchaCode.trim()) {
      notify('请输入验证码', 'error')
      return
    }

    setSubmitting(true)
    try {
      const res =
        type === 'mobile'
          ? await bindMobile({ mobile: trimmed, captchaUuid, captcha: captchaCode })
          : await bindEmail({ email: trimmed, captchaUuid, captcha: captchaCode })
      if (res.status === 200) {
        notify(`${type === 'mobile' ? '手机号' : '邮箱'}绑定成功`)
        onSuccess()
        onClose()
      } else {
        notify(res.info || '绑定失败', 'error')
        loadCaptcha()
        setCaptchaCode('')
      }
    } catch {
      notify('绑定请求失败，请稍后重试', 'error')
    } finally {
      if (mountedRef.current) setSubmitting(false)
    }
  }

  const placeholder = type === 'mobile' ? '请输入 11 位手机号' : '请输入邮箱地址'

  return (
    <div className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="mx-4 w-full max-w-sm rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-(--color-text-primary)">
            {mode === 'change' ? '换绑' : '绑定'}{type === 'mobile' ? '手机号' : '邮箱'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {/* 手机号 / 邮箱输入 */}
          <div>
            <label className="mb-1 block text-xs text-(--color-text-secondary)">
              {type === 'mobile' ? '手机号' : '邮箱地址'}
            </label>
            <input
              type={type === 'mobile' ? 'tel' : 'email'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder}
              maxLength={type === 'mobile' ? 11 : 128}
              className="w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
            />
          </div>

          {/* 图形验证码 */}
          <div>
            <label className="mb-1 block text-xs text-(--color-text-secondary)">验证码</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={captchaCode}
                onChange={(e) => setCaptchaCode(e.target.value)}
                placeholder="请输入验证码"
                maxLength={6}
                className="min-w-0 flex-1 rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
              />

              {captchaUrl ? (
                <img
                  src={captchaUrl}
                  alt="验证码"
                  onClick={loadCaptcha}
                  className="h-9 w-24 shrink-0 cursor-pointer rounded-lg border border-(--color-border) object-cover"
                  title="点击刷新验证码"
                />
              ) : (
                <button
                  type="button"
                  onClick={loadCaptcha}
                  className="flex h-9 w-24 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-(--color-border) text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40"
                >
                  <RefreshCw className="size-3" />
                  刷新
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-(--color-border) px-4 py-2 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || !value.trim() || !captchaCode.trim()}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:opacity-50"
          >
            {submitting && <Loader2 className="size-3 animate-spin" />}
            {mode === 'change' ? '确认换绑' : '确认绑定'}
          </button>
        </div>
      </div>
    </div>
  )
}
