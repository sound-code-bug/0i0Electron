import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SessionUser } from '@/pages/login/components/types'
import { getUserInfo, type UserInfo } from '@/services/api/client-user'
import { clearClientRefreshToken, clearClientToken } from '@/services/api/index'

/** 会话存储键（与旧版 localStorage 键一致，兼容已有本地数据） */
const SESSION_KEY = 'auth:session'

interface AuthState {
  /** 当前登录用户（null 表示未登录） */
  user: SessionUser | null
  /** 写入登录会话（登录 / 注册 / OAuth 成功时调用） */
  setSession: (user: SessionUser) => void
  /** 清除会话（退出登录 / 401 时调用） */
  clearSession: () => void

  /** 用户详细信息（来自 /client/users/info，所有组件共享，避免重复请求） */
  userInfo: UserInfo | null
  /** userInfo 是否正在加载 */
  userInfoLoading: boolean
  /** 手动刷新用户信息（返回 Promise，调用方可 await） */
  fetchUserInfo: () => Promise<UserInfo | null>
  /** 直接设置用户信息（外部已获取数据时使用） */
  setUserInfo: (info: UserInfo | null) => void
}

/** 正在进行的 fetchUserInfo Promise（模块级，防止并发重复请求） */
let fetchUserInfoPromise: Promise<UserInfo | null> | null = null

/** 全局登录会话 store：自动持久化到 localStorage */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      setSession: (user) => {
        set({ user })
        // 登录成功后立即拉取用户信息：侧边栏等组件以 userInfo 判断登录态，
        // 不主动拉取会一直显示未登录（鸡生蛋问题）。
        void get().fetchUserInfo()
      },
      clearSession: () => {
        clearClientToken()
        clearClientRefreshToken()
        set({ user: null, userInfo: null })
      },

      userInfo: null,
      userInfoLoading: false,
      fetchUserInfo: async () => {
        // 已有进行中的请求 → 复用同一个 Promise，避免并发重复
        if (fetchUserInfoPromise) return fetchUserInfoPromise

        set({ userInfoLoading: true })
        fetchUserInfoPromise = getUserInfo()
          .then((res) => {
            if (res.status === 200 && res.data) {
              set({ userInfo: res.data, userInfoLoading: false })
              return res.data
            }
            set({ userInfoLoading: false })
            return null
          })
          .catch(() => {
            set({ userInfoLoading: false })
            return null
          })
          .finally(() => {
            fetchUserInfoPromise = null
          })

        return fetchUserInfoPromise
      },
      setUserInfo: (info) => set({ userInfo: info }),
    }),
    {
      name: SESSION_KEY,
      // 只持久化业务数据，跳过函数
      partialize: (state) => ({ user: state.user }),
      // merge 收到的 persisted 是 zustand 已解包后的 state（即 { user }），
      // 不能再取一层 .state，否则会解成 undefined 导致刷新后登录态丢失。
      merge: (persisted, current) => ({
        ...current,
        ...((persisted ?? {}) as Partial<AuthState>),
      }),
    },
  ),
)

/** 非 hook 场景读取当前用户（如路由守卫、请求层） */
export const getAuthUser = (): SessionUser | null => useAuthStore.getState().user

/**
 * 统一登录态判断：以本地持久化的会话（user）为准。
 * 不能用 userInfo 判断——它不持久化，刷新后需等接口返回，会让已登录用户先显示成未登录。
 */
export const selectIsLoggedIn = (state: Pick<AuthState, 'user'>): boolean => Boolean(state.user)
