import { useEffect, type ReactNode } from 'react'
import { LoginRequiredState } from '@/components/ui/empty-state'
import { selectIsLoggedIn, useAuthStore } from '@/stores/authStore'

/**
 * 含「需登录内容区」的路由清单（前缀匹配，含子页），仅供页面内区域
 * 守卫核对覆盖面，不再做路由级整页拦截：
 * 未登录时页面照常挂载，标题 / 框架 / 布局 / 公开数据区正常显示，
 * 只有需登录的内容区换成统一的 LoginRequiredState（见 RequireLogin）。
 * 公开路由不在此列：/、/characters*、/extensions（目录本身）、/login、
 * /recharge（积分套餐未登录可看，点购买才跳登录）。
 * 注意 /extensions 只有 installed / create 需登录，目录页公开；
 * /recharge 只有 records（充值记录）需登录，套餐页公开。
 */
export const LOGIN_REQUIRED_REGION_PREFIXES = [
  '/dialogue',
  '/scenes',
  '/extensions/installed',
  '/extensions/create',
  '/imageGeneration',
  '/voice-profiles',
  '/notifications',
  '/recharge/records',
  '/personal',
  '/scheduled-tasks',
  '/groups',
  '/memory',
] as const

/**
 * 页面内判断登录态的统一入口（与 selectIsLoggedIn 同源，以本地持久化
 * 会话为准，不用 userInfo，避免刷新后已登录先闪未登录）。
 * 页面框架层若有需登录的请求，必须先以此判断、未登录直接跳过，
 * 不要发请求、不要拿 0 数据冒充空列表。
 */
export function useIsLoggedIn(): boolean {
  return useAuthStore(selectIsLoggedIn)
}

interface RequireLoginProps {
  children: ReactNode
  /** compact 用于侧栏、弹窗等小区域；默认内容区卡片版 */
  compact?: boolean
  className?: string
  /** 自定义未登录占位；不传则用统一 LoginRequiredState */
  fallback?: ReactNode
}

/**
 * 区域级登录守卫：包住页面里「需登录」的那块内容区即可，
 * 页面标题 / 框架 / 公开区留在它外面照常渲染。
 * 未登录时 children 根本不挂载，里面的请求 / 副作用不会发出，
 * 只在该区域显示统一的 LoginRequiredState 卡片。
 */
export function RequireLogin({
  children,
  compact = false,
  className,
  fallback,
}: RequireLoginProps) {
  const isLoggedIn = useIsLoggedIn()

  if (!isLoggedIn) {
    return <>{fallback ?? <LoginRequiredState compact={compact} className={className} />}</>
  }

  return <>{children}</>
}

interface Props {
  children: ReactNode
  /** 独立窗口（语音通话）无主布局、无页面框架：未登录态占满整个窗口 */
  fullScreen?: boolean
}

/**
 * 主窗口：不再做路由级整页拦截，页面一律正常挂载渲染框架，
 * 未登录只由页面内的 RequireLogin 在对应内容区显示登录引导。
 * 这里仅负责已登录时拉取用户信息（fetchUserInfo 无会话时本身不发请求）。
 * fullScreen 仅供无框架的独立窗口（语音通话）：未登录不挂载通话页，
 * 整窗显示统一登录引导，避免未登录发起通话请求。
 */
export default function AuthGuard({ children, fullScreen = false }: Props) {
  const user = useAuthStore((state) => state.user)
  const isLoggedIn = useIsLoggedIn()
  const fetchUserInfo = useAuthStore((state) => state.fetchUserInfo)

  useEffect(() => {
    if (user) void fetchUserInfo()
  }, [fetchUserInfo, user])

  if (fullScreen && !isLoggedIn) {
    return (
      <div className="flex h-screen w-screen items-center justify-center overflow-y-auto bg-(--color-bg-primary)">
        <LoginRequiredState />
      </div>
    )
  }

  return <>{children}</>
}
