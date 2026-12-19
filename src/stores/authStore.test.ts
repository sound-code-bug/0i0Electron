import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UserInfo } from '@/services/api/client-user'

const mocks = vi.hoisted(() => {
  const storage = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, String(value)),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
    key: (index: number) => [...storage.keys()][index] ?? null,
    get length() {
      return storage.size
    },
  }
  const ipcRenderer = {
    invoke: vi.fn(() => Promise.resolve({ ok: true })),
    on: vi.fn(),
    off: vi.fn(),
    send: vi.fn(),
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: localStorage,
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage, addEventListener: () => {}, ipcRenderer },
  })
  return {
    getUserInfo: vi.fn(),
    getClientToken: vi.fn(() => 'token'),
    ipcRenderer,
  }
})

vi.mock('@/services/api/client-user', () => ({
  getUserInfo: mocks.getUserInfo,
}))
vi.mock('@/services/api/index', () => ({
  clearClientAuthSession: vi.fn(),
  getClientToken: mocks.getClientToken,
}))
vi.mock('@/services/message-cache', () => ({
  clearCachedMessages: vi.fn(),
}))
vi.mock('@/services/interaction-tools', () => ({
  resetInteractionStore: vi.fn(),
}))
vi.mock('@/services/conversation-max-permission', () => ({
  clearConversationMaxPermissions: vi.fn(),
}))
vi.mock('@/services/execution-first-mode', () => ({
  clearExecutionFirstModes: vi.fn(),
}))
vi.mock('@/stores/notificationStore', () => ({
  useNotificationStore: { setState: vi.fn() },
}))
vi.mock('@/utils/body-profile', () => ({
  clearAllBodyProfiles: vi.fn(),
}))
vi.mock('@/utils/request', () => ({
  onUnauthorized: vi.fn(),
}))

import { useAuthStore } from './authStore'

function makeUser(nickname: string): UserInfo {
  return {
    id: 1,
    uid: '1001',
    account: 'tester',
    user_nickname: nickname,
    username: nickname,
    user_mobile: '',
    mobile: '',
    email: null,
    user_pic: '',
    avatar: '',
    profile_avatar_text: '',
    profile_description: '',
    gender: 'unknown',
    member_level: 1,
    company_master_id: 0,
    points: 0,
    created_at: '2026-01-01 00:00:00',
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  mocks.getUserInfo.mockReset()
  mocks.getClientToken.mockReturnValue('token')
  mocks.ipcRenderer.invoke.mockClear()
  useAuthStore.setState({
    user: { token: 'token', _source: 'api' },
    userInfo: null,
    userInfoLoading: false,
  })
})

describe('authStore user info sync', () => {
  it('keeps a saved profile when an earlier user-info request returns stale data', async () => {
    const pending = deferred<{ status: number; info: string; data: UserInfo }>()
    mocks.getUserInfo.mockReset()
    mocks.getUserInfo.mockReturnValueOnce(pending.promise)
    useAuthStore.setState({ userInfo: null, userInfoLoading: false })

    const request = useAuthStore.getState().fetchUserInfo()
    useAuthStore.getState().setUserInfo(makeUser('新称呼'))

    pending.resolve({
      status: 200,
      info: 'ok',
      data: makeUser('旧称呼'),
    })
    await request

    expect(useAuthStore.getState().userInfo?.user_nickname).toBe('新称呼')
    expect(useAuthStore.getState().userInfoLoading).toBe(false)
  })

  it('syncs saved profile fields without rolling back newer data', () => {
    useAuthStore.getState().setUserInfo({ ...makeUser('旧称呼'), points: 42 })
    useAuthStore.getState().applyUserProfile({
      ...makeUser('新称呼'),
      avatar: 'avatar/new.png',
      user_pic: 'avatar/new.png',
      points: 0,
    })

    const user = useAuthStore.getState().userInfo
    expect(user?.user_nickname).toBe('新称呼')
    expect(user?.avatar).toBe('avatar/new.png')
    expect(user?.points).toBe(42)
    expect(mocks.ipcRenderer.invoke).toHaveBeenCalledWith(
      'auth:user-profile:sync',
      expect.objectContaining({ user_nickname: '新称呼' }),
    )
  })

  it('applies a profile update from another window without broadcasting it back', () => {
    useAuthStore.getState().setUserInfo(makeUser('旧称呼'))
    mocks.ipcRenderer.invoke.mockClear()

    const listener = mocks.ipcRenderer.on.mock.calls.find(
      ([channel]) => channel === 'auth:user-profile:changed',
    )?.[1] as ((event: unknown, payload: unknown) => void) | undefined
    expect(listener).toBeTypeOf('function')

    listener?.({}, { ...makeUser('另一窗口保存'), avatar: 'avatar/remote.png' })

    expect(useAuthStore.getState().userInfo?.user_nickname).toBe('另一窗口保存')
    expect(useAuthStore.getState().userInfo?.avatar).toBe('avatar/remote.png')
    expect(mocks.ipcRenderer.invoke).not.toHaveBeenCalled()
  })

  it('does not restore an old account profile after logout', async () => {
    const pending = deferred<{ status: number; info: string; data: UserInfo }>()
    mocks.getUserInfo.mockReset()
    mocks.getUserInfo.mockReturnValueOnce(pending.promise)
    useAuthStore.setState({ userInfo: null, userInfoLoading: false })

    const request = useAuthStore.getState().fetchUserInfo()
    useAuthStore.getState().clearSession()

    pending.resolve({
      status: 200,
      info: 'ok',
      data: makeUser('旧账号'),
    })
    await request

    expect(useAuthStore.getState().userInfo).toBeNull()
    expect(useAuthStore.getState().user).toBeNull()
  })
})
