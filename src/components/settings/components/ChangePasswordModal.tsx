import { useState } from 'react'
import { KeyRound, Loader2, X } from 'lucide-react'

import { changePassword } from '@/services/api/client-user'

export default function ChangePasswordModal({
  onClose,
  notify,
}: {
  onClose: () => void
  notify: (msg: string, type?: 'success' | 'error') => void
}) {
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (!oldPassword) {
      notify('请输入原密码', 'error')
      return
    }
    if (newPassword.length < 8) {
      notify('新密码至少需要 8 位', 'error')
      return
    }
    if (newPassword !== confirmPassword) {
      notify('两次输入的新密码不一致', 'error')
      return
    }

    setSubmitting(true)
    try {
      const result = await changePassword({ oldPassword, newPassword })
      if (result.status === 200) {
        notify('密码修改成功')
        onClose()
      } else {
        notify(result.info || '密码修改失败', 'error')
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : '密码修改失败，请稍后重试', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="mx-4 w-full max-w-sm rounded-2xl border border-(--color-border) bg-(--color-bg-secondary) p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-(--color-accent)" />
            <h3 className="text-base font-semibold text-(--color-text-primary)">修改密码</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-xs text-(--color-text-secondary)">原密码</span>
            <input
              type="password"
              value={oldPassword}
              onChange={(event) => setOldPassword(event.target.value)}
              maxLength={72}
              autoComplete="current-password"
              className="w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) focus:border-(--color-accent)/50 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-(--color-text-secondary)">新密码（至少 8 位）</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              maxLength={72}
              autoComplete="new-password"
              className="w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) focus:border-(--color-accent)/50 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-(--color-text-secondary)">再次输入新密码</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              maxLength={72}
              autoComplete="new-password"
              onKeyDown={(event) => {
                if (event.key === 'Enter') void handleSubmit()
              }}
              className="w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) focus:border-(--color-accent)/50 focus:outline-none"
            />
          </label>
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
            onClick={() => void handleSubmit()}
            disabled={submitting || !oldPassword || !newPassword || !confirmPassword}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:opacity-50"
          >
            {submitting && <Loader2 className="size-3 animate-spin" />}
            确认修改
          </button>
        </div>
      </div>
    </div>
  )
}
