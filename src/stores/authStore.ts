import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SessionUser } from '@/pages/login/components/types'
import { getUserInfo, type UserInfo } from '@/services/api/client-user'
import {
  clearClientRefreshToken,
  clearClientToken,
  getClientToken,
} from '@/services/api/index'
import { clearCachedMessages } from '@/services/message-cache'
import { resetInteractionStore } from '@/services/interaction-tools'
import { clearConversationMaxPermissions } from '@/services/conversation-max-permission'
import { clearExecutionFirstModes } from '@/services/execution-first-mode'
import { useNotificationStore } from '@/stores/notificationStore'
import { clearAllBodyProfiles } from '@/utils/body-profile'
import { onUnauthorized } from '@/utils/request'

/** 会话存储键（与旧版 localStorage 键一致，兼容已有本地数据） */
const SESSION_KEY = 'auth:session'

/** 与当前用户绑定、必须随登出清理的 localStorage 键 */
const USER_SCOPED_STORAGE_KEYS = [
  'dialogue:pinned-conversations',
  // 会话级「最大权限」授权：换账号必须失效
  '0i0.conversation-max-permission.v1',
  // 会话级「执行优先」模式：换账号必须失效
  '0i0.execution-first-mode.v1',
]

/** 与当前用户绑定、必须随登出清理的 localStorage 键前缀 */
const USER_SCOPED_STORAGE_PREFIXES = [
  // 每个 Agent 的系统权限
  '0i0.agent-system-permissions.v1:',
  // Hermes 记忆（含旧版固定键 hermes-facts 与按用户隔离的 hermes-facts:<uid>）
  'hermes-facts',
]

/** 删除用户态 localStorage 键（置顶会话 / 系统权限 / 记忆等） */
function removeUserScopedStorageKeys(): void {
  if (typeof window === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key) continue
      if (
        USER_SCOPED_STORAGE_KEYS.includes(key) ||
        USER_SCOPED_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
      ) {
        keys.push(key)
      }
    }
    for (const key of keys) window.localStorage.removeItem(key)
  } catch {
    /* 本地存储不可用时忽略 */
  }
}

/**
 * 统一清理与当前用户绑定的状态：通知中心、对话消息缓存、置顶会话、
 * Agent 系统权限、Hermes 记忆、体型设定/参考图、人机交互审批集合。
 *
 * 登出（handleLogout / clearSession）与 401 登录失效都调用它，
 * 避免换账号后继承上一个账号的本地数据。
 */
export function clearUserScopedState(): void {
  try {
    useNotificationStore.setState({
      notifications: [],
      unreadCount: null,
      loading: false,
      loaded: false,
    })
  } catch {
    /* 通知 store 尚未初始化时忽略 */
  }

  // 对话消息本地缓存（主进程 userData/message-cache，不传 uuid 清空全部）
  void clearCachedMessages()

  // 侧边浏览器使用 persist 分区，退出登录时清掉 Cookie/存储，避免换账号继承会话
  try {
    const ipc = (window as unknown as {
      ipcRenderer?: { invoke?: (channel: string) => Promise<unknown> }
    }).ipcRenderer
    void ipc?.invoke?.('browser:clear-session')
  } catch {
    /* 非 Electron 环境忽略 */
  }

  removeUserScopedStorageKeys()
  clearAllBodyProfiles()

  // 人机交互：清理 pending 审批与已放行的会话审批集合
  try {
    resetInteractionStore()
  } catch {
    /* 交互 store 尚未初始化时忽略 */
  }

  // 会话级最大权限授权
  clearConversationMaxPermissions()
  // 会话级执行优先模式
  clearExecutionFirstModes()
}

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
        // 先清用户态再清会话：避免其它订阅者在 user 变 null 时读到旧账号数据
        clearUserScopedState()
        set({ user: null, userInfo: null })
      },

      userInfo: null,
      userInfoLoading: false,
      fetchUserInfo: async () => {
        // 没有会话 / token 时不再请求：401 后会留下空的 user，
        // 这类页面仍会调 fetchUserInfo，请求只会重复 401 并让资料一直“加载中”。
        if (!get().user || !getClientToken()) {
          set({ userInfoLoading: false, userInfo: null })
          return null
        }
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
 * 401 登录失效（token 已被请求层清除）必须视为登出。
 *
 * 之前只清用户态数据、保留 session.user，导致左下角继续按本地会话显示“已登录”，
 * 而所有接口都在 401。这里同时清会话，侧栏会立即回到未登录状态；
 * 跳转仍由需要登录的页面（如 AuthGuard）决定，避免后台轮询把普通浏览打断。
 */
onUnauthorized(() => {
  useAuthStore.getState().clearSession()
})

/**
 * 统一登录态判断：以本地持久化的会话（user）为准。
 * 不能用 userInfo 判断——它不持久化，刷新后需等接口返回，会让已登录用户先显示成未登录。
 */
export const selectIsLoggedIn = (state: Pick<AuthState, 'user'>): boolean => Boolean(state.user)
