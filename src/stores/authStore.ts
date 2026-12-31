import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SessionUser } from '@/pages/login/components/types'
import { getUserInfo, type UserInfo } from '@/services/api/client-user'
import {
  clearClientAuthSession,
  ensureAuthSessionHydrated,
  getClientToken,
  revokeClientAuthSession,
} from '@/services/api/index'
import { clearCachedMessages } from '@/services/message-cache'
import { resetInteractionStore } from '@/services/interaction-tools'
import { clearConversationMaxPermissions } from '@/services/conversation-max-permission'
import { clearAllAgentSystemPermissions } from '@/services/system-permissions'
import { clearAllVirtualLifeComputerAwareness } from '@/services/virtual-life-computer-awareness'
import { clearPrivateImagePolicy } from '@/services/private-image-policy'
import { clearExecutionFirstModes } from '@/services/execution-first-mode'
import { useNotificationStore } from '@/stores/notificationStore'
import { clearAllBodyProfiles } from '@/utils/body-profile'
import { AUTH_EXPIRED_MESSAGE, onUnauthorized } from '@/utils/request'
import { message } from '@/components/ui/message'

/** 会话存储键（与旧版 localStorage 键一致，兼容已有本地数据） */
const SESSION_KEY = 'auth:session'

/** 登录/注册响应 data 里绝不能落盘的令牌类字段 */
const TOKEN_FIELDS = [
  'token',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
] as const

/**
 * 持久化前剔除全部令牌类字段：access/refresh token 只存主进程
 * safeStorage 密文 + 内存缓存，localStorage 里的会话只保留 _source
 * 等非敏感字段判断登录态。LoginForm/RegisterForm 把响应 data 整体
 * 展开进 SessionUser，只删 token 会把 refresh_token/expires_* 明文
 * 落盘（且是登录时的旧值，轮换后也不会更新）。
 * 内存中的 user 仍可带 token（部分页面用它做缓存隔离），但绝不落盘。
 */
function stripTokenFromUser(
  user: SessionUser | null,
): SessionUser | null {
  if (!user) return user
  if (!TOKEN_FIELDS.some((field) => field in user)) return user
  const rest = { ...(user as Record<string, unknown>) }
  for (const field of TOKEN_FIELDS) delete rest[field]
  return rest as SessionUser
}

/** 与当前用户绑定、必须随登出清理的 localStorage 键 */
const USER_SCOPED_STORAGE_KEYS = [
  'dialogue:pinned-conversations',
  // 会话级「最大权限」授权：换账号必须失效
  '0i0.conversation-max-permission.v1',
  // 本机画面策略：换账号恢复「不出本机」默认
  '0i0.private-image-policy.v1',
  // 会话级「执行优先」模式：换账号必须失效
  '0i0.execution-first-mode.v1',
]

/** 与当前用户绑定、必须随登出清理的 localStorage 键前缀 */
const USER_SCOPED_STORAGE_PREFIXES = [
  // 每个 Agent 的系统权限（含迁移标记）
  '0i0.agent-system-permissions.v1:',
  '0i0.agent-system-permissions-migrations.',
  // 会话级「允许访问电脑」授权
  '0i0.virtual-life-computer-awareness.v1:',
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

  // 权限与电脑使用：单项权限 / 电脑访问 / 本机画面 / 会话最大权限
  // 一并清空（含各服务内存缓存），下个账号不继承授权。
  // 终端审批模式是设备级偏好且默认即最大权限，清掉反而会从手动审核
  // 回退到全开，故保留用户在本机的选择。
  clearAllAgentSystemPermissions()
  clearAllVirtualLifeComputerAwareness()
  clearPrivateImagePolicy()
  clearConversationMaxPermissions()
  // 会话级执行优先模式
  clearExecutionFirstModes()
}

interface AuthState {
  /** 当前登录用户（null 表示未登录） */
  user: SessionUser | null
  /** 写入登录会话（登录 / 注册 / OAuth 成功时调用） */
  setSession: (user: SessionUser) => void
  /**
   * 清除会话（退出登录 / 401 时调用）。
   * 默认先通知后端撤销 refresh token（失败不阻塞本地清理）；
   * 401 登录失效时令牌已无效，传 { revoke: false } 跳过撤销请求。
   */
  clearSession: (options?: { revoke?: boolean }) => void

  /** 用户详细信息（来自 /client/users/info，所有组件共享，避免重复请求） */
  userInfo: UserInfo | null
  /** userInfo 是否正在加载 */
  userInfoLoading: boolean
  /** 手动刷新用户信息（返回 Promise，调用方可 await） */
  fetchUserInfo: () => Promise<UserInfo | null>
  /** 直接设置用户信息（外部已获取数据时使用） */
  setUserInfo: (info: UserInfo | null) => void
  /**
   * 用资料保存接口的返回值同步账号资料。
   * 只覆盖资料字段，避免把并发更新过的积分等字段回退成旧快照。
   */
  applyUserProfile: (
    info: UserInfo,
    options?: { broadcast?: boolean },
  ) => void
}

/** 正在进行的 fetchUserInfo Promise（模块级，防止并发重复请求） */
let fetchUserInfoPromise: Promise<UserInfo | null> | null = null

/**
 * 用户信息本地写入版本。
 *
 * 资料保存会直接把接口返回的用户信息写进 store；保存前发出的 /users/info
 * 请求如果晚到，不能再用旧值把刚保存的昵称、头像、性别覆盖回去。
 */
let userInfoRevision = 0

/** 作废进行中的用户信息请求（切换账号 / 退出登录时使用） */
function invalidateUserInfoFetch(): void {
  userInfoRevision += 1
  fetchUserInfoPromise = null
}

/** 把资料变更广播给其它窗口（设置窗口 / 主窗口共用同一个账号） */
function broadcastUserProfile(profile: UserInfo): void {
  if (typeof window === 'undefined' || !window.ipcRenderer) return
  void window.ipcRenderer
    .invoke('auth:user-profile:sync', profile)
    .catch(() => {})
}

/** 全局登录会话 store：自动持久化到 localStorage */
export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      setSession: (user) => {
        // 上一个账号还在途中的资料请求不能沿用到新账号
        invalidateUserInfoFetch()
        set({ user })
        // 登录成功后立即拉取用户信息：侧边栏等组件以 userInfo 判断登录态，
        // 不主动拉取会一直显示未登录（鸡生蛋问题）。
        void get().fetchUserInfo()
      },
      clearSession: (options) => {
        // 登出撤销必须在清本地令牌前同步抓取 refresh token 发出；
        // 请求失败不阻塞下面的本地登出清理（见 revokeClientAuthSession）。
        if (options?.revoke !== false) revokeClientAuthSession()
        clearClientAuthSession()
        // 先清用户态再清会话：避免其它订阅者在 user 变 null 时读到旧账号数据
        clearUserScopedState()
        // 退出时作废在途请求，避免它回来后把旧账号资料写回 store
        invalidateUserInfoFetch()
        set({ user: null, userInfo: null, userInfoLoading: false })
      },

      userInfo: null,
      userInfoLoading: false,
      fetchUserInfo: async () => {
        // token 只存内存缓存，启动时经 IPC 从主进程密文加载；
        // 水合完成前 getClientToken() 为空，不能据此误判未登录。
        await ensureAuthSessionHydrated()
        // 没有会话 / token 时不再请求：401 后会留下空的 user，
        // 这类页面仍会调 fetchUserInfo，请求只会重复 401 并让资料一直“加载中”。
        if (!get().user || !getClientToken()) {
          set({ userInfoLoading: false, userInfo: null })
          return null
        }
        // 已有进行中的请求 → 复用同一个 Promise，避免并发重复
        if (fetchUserInfoPromise) return fetchUserInfoPromise

        const requestRevision = userInfoRevision
        set({ userInfoLoading: true })

        let request: Promise<UserInfo | null>
        request = getUserInfo()
          .then((res) => {
            if (res.status === 200 && res.data) {
              // 请求期间资料已被保存/修改：以本地新值为准，丢弃这份旧数据
              if (requestRevision !== userInfoRevision) return get().userInfo
              userInfoRevision += 1
              set({ userInfo: res.data, userInfoLoading: false })
              return res.data
            }
            if (requestRevision === userInfoRevision) {
              set({ userInfoLoading: false })
            }
            return null
          })
          .catch(() => {
            if (requestRevision === userInfoRevision) {
              set({ userInfoLoading: false })
            }
            return null
          })
          .finally(() => {
            // 请求被作废后可能已有新请求，不能把新 Promise 一起清掉
            if (fetchUserInfoPromise === request) fetchUserInfoPromise = null
          })

        fetchUserInfoPromise = request
        return request
      },
      setUserInfo: (info) => {
        // 保存资料后的本地写入立即生效，并让更早发出的请求结果失效
        userInfoRevision += 1
        set({ userInfo: info, userInfoLoading: false })
      },
      applyUserProfile: (info, options) => {
        const current = get().userInfo
        const next = current
          ? {
              ...current,
              user_nickname: info.user_nickname,
              username: info.username,
              avatar: info.avatar,
              user_pic: info.user_pic,
              profile_avatar_text: info.profile_avatar_text,
              profile_description: info.profile_description,
              gender: info.gender,
            }
          : info
        userInfoRevision += 1
        set({ userInfo: next, userInfoLoading: false })
        // 设置窗口和主窗口各自持有一份 authStore：保存方广播给主进程，
        // 其他窗口收到后直接更新；接收方不能再广播，避免来回死循环。
        if (options?.broadcast !== false) broadcastUserProfile(info)
      },
    }),
    {
      name: SESSION_KEY,
      // 只持久化业务数据，跳过函数；user 里的 token/refresh_token/
      // expires_* 必须剔除，令牌持久化走主进程 safeStorage
      // （见 services/api 的水合/迁移）。
      partialize: (state) => ({ user: stripTokenFromUser(state.user) }),
      // merge 收到的 persisted 是 zustand 已解包后的 state（即 { user }），
      // 不能再取一层 .state，否则会解成 undefined 导致刷新后登录态丢失。
      // 旧版持久化数据里 user.token/refresh_token/expires_* 是明文：
      // 水合时一并剔除，避免再被写回 localStorage；存量明文的原地
      // 清理重写由 api 层水合完成（见 services/api 的
      // removeLegacyTokenKeys，access token 迁移在模块加载时同步抓取）。
      merge: (persisted, current) => {
        const restored = (persisted ?? {}) as Partial<AuthState>
        return {
          ...current,
          ...restored,
          user: stripTokenFromUser(restored.user ?? null),
        }
      },
    },
  ),
)

/** 非 hook 场景读取当前用户（如路由守卫、请求层） */
export const getAuthUser = (): SessionUser | null => useAuthStore.getState().user

/**
 * token 静默轮换后同步内存会话里的 token。
 * 部分页面会从 session.user 读取 token 做缓存隔离，不同步会让 UI 会话与
 * 真实凭证长期不一致。持久化时 partialize 会剔除 token，不会落 localStorage。
 */
if (typeof window !== 'undefined') {
  window.addEventListener('0i0:auth-token-refreshed', (event) => {
    const token = String(
      (event as CustomEvent<{ token?: string }>).detail?.token ?? '',
    ).trim()
    if (!token) return
    const current = useAuthStore.getState().user
    if (!current || !('token' in current) || current.token === token) return
    useAuthStore.setState({ user: { ...current, token } })
  })

  // 另一个窗口保存了资料：接收主进程转发的完整用户信息，更新本地 store。
  // 不再广播回去，避免两个窗口互相触发。
  window.ipcRenderer?.on(
    'auth:user-profile:changed',
    (_event: unknown, payload: unknown) => {
      if (!payload || typeof payload !== 'object') return
      useAuthStore
        .getState()
        .applyUserProfile(payload as UserInfo, { broadcast: false })
    },
  )
}

/**
 * 401 登录失效（refresh 一次仍失败、token 已被请求层清除）必须视为登出：
 * 清会话（access/refresh 一并清掉）、明确提示，并跳登录页重新登录。
 * 游客本来就没有凭证时请求 401 彻底静默（不清会话/不弹错/不跳转）；
 * 独立窗口（设置/通话等）只提示不跳转，由主窗口完成重新登录。
 * 登录成功后 setClientAuthSession 写入新 token，请求层锁存自动解除。
 */
onUnauthorized(({ hadToken }) => {
  // 游客（无 token）401 彻底静默：不清会话、不弹错、不跳转。
  if (!hadToken) return
  // 401 时令牌已被后端判定失效，不再发登出撤销请求
  useAuthStore.getState().clearSession({ revoke: false })
  if (typeof window === 'undefined') return
  message.error(AUTH_EXPIRED_MESSAGE)
  const hashPath = window.location.hash.replace(/^#/, '').split('?')[0]
  const independentWindow = [
    '/settings-window',
    '/graph-preview',
    '/reference-picker-window',
    '/voice-call-window',
  ].includes(hashPath)
  if (!independentWindow && hashPath !== '/login') {
    window.location.hash = '#/login?reason=auth-expired'
  }
})

/**
 * 统一登录态判断：以本地持久化的会话（user）为准。
 * 不能用 userInfo 判断——它不持久化，刷新后需等接口返回，会让已登录用户先显示成未登录。
 */
export const selectIsLoggedIn = (state: Pick<AuthState, 'user'>): boolean => Boolean(state.user)
