import { useEffect, type ReactNode } from 'react'
import { useAuthStore } from '@/stores/authStore'

interface Props {
  children: ReactNode
}

export default function AuthGuard({ children }: Props) {
  const user = useAuthStore((state) => state.user)
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo)

  useEffect(() => {
    if (user) void fetchUserInfo()
  }, [fetchUserInfo, user])

  // 登录改为可选：未登录用户仍可浏览页面，由页面按需展示登录引导。
  return <>{children}</>
}
