import { useEffect, useRef, useState } from 'react'
import { Camera, Loader2, X } from 'lucide-react'
import { updateProfile, uploadAvatar, type UserInfo } from '@/services/api/client-user'
import { useAuthStore } from '@/stores/authStore'
import { attachUrl } from '@/utils/attach'

/** 性别选项（与后端 gender 字段对应） */
export const GENDER_OPTIONS: Array<{ value: 'male' | 'female' | 'unknown'; label: string }> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'unknown', label: '未知' },
]

/** 编辑资料弹窗：上传头像 + 修改昵称 */
export default function EditProfileModal({
  user,
  onClose,
  onSuccess,
  notify,
}: {
  user: UserInfo
  onClose: () => void
  onSuccess: (user: UserInfo) => void
  notify: (msg: string, type?: 'success' | 'error') => void
}) {
  const [nickname, setNickname] = useState(user.user_nickname || '')
  /** 性别：编辑资料时与昵称/头像一起保存 */
  const [gender, setGender] = useState<'male' | 'female' | 'unknown'>(user.gender || 'unknown')
  /** 已上传成功的头像路径（选择后立即上传，无需等“保存”） */
  const [avatarPath, setAvatarPath] = useState('')
  /** 头像上传中（选择后即时上传） */
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarPreview, setAvatarPreview] = useState<string>(
    user.avatar || user.user_pic || '',
  )
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  /** 选择头像后立即上传至服务器拿到链接，点“保存”时再把该地址提交给服务器 */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      notify('请选择图片文件', 'error')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('图片大小不能超过 5MB', 'error')
      return
    }
    // 先展示本地预览，上传完成后再替换为服务器返回的路径
    const originalAvatar = user.avatar || user.user_pic || ''
    setAvatarPreview(URL.createObjectURL(file))
    setAvatarUploading(true)
    uploadAvatar(file)
      .then((uploadRes) => {
        if (!mountedRef.current) return
        if (uploadRes.status !== 200 || !uploadRes.data?.path) {
          notify(uploadRes.info || '头像上传失败', 'error')
          setAvatarPreview(originalAvatar)
          return
        }
        setAvatarPath(uploadRes.data.path)
        setAvatarPreview(uploadRes.data.path)
        notify('头像已上传')
      })
      .catch(() => {
        if (mountedRef.current) {
          setAvatarPreview(originalAvatar)
          notify('头像上传失败，请稍后重试', 'error')
        }
      })
      .finally(() => {
        if (mountedRef.current) setAvatarUploading(false)
      })
  }

  const handleSave = async () => {
    const trimmed = nickname.trim()
    if (!trimmed) {
      notify('昵称不能为空', 'error')
      return
    }
    setSubmitting(true)
    try {
      // 对话里的头像字默认取昵称首字；只有它仍是旧昵称首字时才跟着改，
      // 不覆盖用户在对话身份里单独设置过的头像字。
      const previousInitial = Array.from(user.user_nickname || user.username || '')[0] || ''
      const nextInitial = Array.from(trimmed)[0] || ''
      const avatarText = (user.profile_avatar_text || '').trim()
      const syncAvatarText =
        nextInitial !== '' && (avatarText === '' || avatarText === previousInitial)

      // 将上传接口返回的图片地址提交给服务器
      const response = await updateProfile({
        user_nickname: trimmed,
        ...(avatarPath ? { user_pic: avatarPath } : {}),
        ...(syncAvatarText ? { profile_avatar_text: nextInitial } : {}),
        gender,
      })
      if (response.status !== 200 || !response.data) {
        notify(response.info || '资料更新失败，请稍后重试', 'error')
        if (mountedRef.current) setSubmitting(false)
        return
      }
      // 接口已经返回完整的用户资料：立即写回全局 store，让侧边栏、个人中心、
      // 对话身份、群头像等所有读取用户资料的地方同步更新，不再依赖二次请求。
      useAuthStore.getState().applyUserProfile(response.data)
      notify('资料更新成功')
      // 立即关闭弹窗并退出 loading
      setSubmitting(false)
      onSuccess(response.data)
      onClose()
    } catch {
      notify('请求失败，请稍后重试', 'error')
      if (mountedRef.current) setSubmitting(false)
    }
  }

  const avatarDisplayUrl = avatarPreview ? attachUrl(avatarPreview) : ''

  return (
    <div className="app-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="mx-4 w-full max-w-sm rounded-xl border border-(--color-border) bg-(--color-bg-secondary) p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-base font-semibold text-(--color-text-primary)">编辑资料</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--color-text-secondary) transition-colors hover:bg-(--color-sidebar-hover)"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-4">
          {/* 头像区域：点击更换 */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={avatarUploading}
            className="group/avatar relative cursor-pointer"
          >
            {avatarDisplayUrl ? (
              <img
                src={attachUrl(avatarDisplayUrl)}
                alt="头像"
                className="size-20 rounded-full object-cover ring-2 ring-(--color-border) transition-opacity group-hover/avatar:opacity-70"
              />
            ) : (
              <span className="flex size-20 items-center justify-center rounded-full bg-(--color-accent)/10 text-2xl font-bold text-(--color-accent) ring-2 ring-(--color-border)">
                {nickname.slice(0, 1) || '?'}
              </span>
            )}
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/30 opacity-0 transition-opacity group-hover/avatar:opacity-100">
              {avatarUploading ? (
                <Loader2 className="size-5 animate-spin text-white" />
              ) : (
                <Camera className="size-5 text-white" />
              )}
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <p className="text-[11px] text-(--color-text-secondary)">点击更换头像</p>

          {/* 昵称输入 */}
          <div className="w-full">
            <label className="mb-1 block text-xs text-(--color-text-secondary)">
              AI 对你的称呼
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="输入昵称"
              maxLength={20}
              className="w-full rounded-xl border border-(--color-border) bg-(--color-bg-primary) px-3 py-2 text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary) focus:border-(--color-accent)/50 focus:outline-none"
            />
          </div>

          {/* 性别选择 */}
          <div className="w-full">
            <label className="mb-1 block text-xs text-(--color-text-secondary)">
              性别
            </label>
            <div className="flex items-center gap-2">
              {GENDER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGender(opt.value)}
                  className={`flex flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-xs transition-colors ${
                    gender === opt.value
                      ? 'border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)'
                      : 'border-(--color-border) text-(--color-text-secondary) hover:border-(--color-accent)/40'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-(--color-border) px-4 py-2 text-xs text-(--color-text-secondary) transition-colors hover:border-(--color-accent)/40"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={submitting || avatarUploading}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-(--color-accent) px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-(--color-accent-hover) disabled:opacity-50"
          >
            {submitting && <Loader2 className="size-3 animate-spin" />}
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
