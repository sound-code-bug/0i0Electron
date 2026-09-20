import { useRef, useState } from 'react'
import { Loader2, UserRound } from 'lucide-react'

export interface ProfileSetupValues {
  user_nickname: string
  gender: 'male' | 'female'
}

interface Props {
  submitting: boolean
  error: string
  onErrorChange: (message: string) => void
  onConfirm: (values: ProfileSetupValues) => void
  onSkip: () => void
}

const GENDER_OPTIONS: Array<{ value: ProfileSetupValues['gender']; label: string }> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
]

/** 注册成功后的首次资料完善弹窗 */
export default function ProfileSetupDialog({
  submitting,
  error,
  onErrorChange,
  onConfirm,
  onSkip,
}: Props) {
  const [nickname, setNickname] = useState('')
  const [gender, setGender] = useState<ProfileSetupValues['gender'] | null>(null)
  const nicknameRef = useRef<HTMLInputElement>(null)

  const handleConfirm = () => {
    const value = nickname.trim()
    if (!value) {
      onErrorChange('请输入昵称')
      nicknameRef.current?.focus()
      return
    }
    if (!gender) {
      onErrorChange('请选择性别')
      return
    }
    onErrorChange('')
    onConfirm({ user_nickname: value, gender })
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-setup-title"
        className="animate-page-enter w-full max-w-[420px] rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--color-accent)/10 text-(--color-accent)">
            <UserRound className="size-5" />
          </span>
          <div className="min-w-0">
            <h3
              id="profile-setup-title"
              className="text-base font-semibold text-(--color-text-primary)"
            >
              完善个人资料
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-(--color-text-secondary)">
              设置昵称和性别，让对话体验更自然，之后也可以随时修改。
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="profile-setup-nickname"
              className="mb-1.5 block text-xs font-medium text-(--color-text-secondary)"
            >
              自定义昵称
            </label>
            <input
              ref={nicknameRef}
              id="profile-setup-nickname"
              type="text"
              value={nickname}
              onChange={(event) => {
                setNickname(event.target.value)
                if (error) onErrorChange('')
              }}
              placeholder="请输入你希望被称呼的名字"
              maxLength={20}
              disabled={submitting}
              autoFocus
              className="h-11 w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3.5 text-sm text-(--color-text-primary) outline-none transition-colors placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/60 disabled:opacity-60"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-(--color-text-secondary)">
              选择性别
            </span>
            <div className="grid grid-cols-2 gap-2">
              {GENDER_OPTIONS.map((option) => {
                const active = gender === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setGender(option.value)
                      if (error) onErrorChange('')
                    }}
                    disabled={submitting}
                    aria-pressed={active}
                    className={`h-11 cursor-pointer rounded-xl border text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                        : 'border-(--color-border) bg-(--color-bg-primary) text-(--color-text-secondary) hover:border-(--color-accent)/40 hover:text-(--color-text-primary)'
                    }`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-500">
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onSkip}
            disabled={submitting}
            className="h-9 cursor-pointer rounded-lg border border-(--color-border) px-4 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40 hover:text-(--color-text-primary) disabled:cursor-not-allowed disabled:opacity-50"
          >
            跳过
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-(--color-accent) px-5 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="size-3.5 animate-spin" />}
            确认
          </button>
        </div>
      </div>
    </div>
  )
}
