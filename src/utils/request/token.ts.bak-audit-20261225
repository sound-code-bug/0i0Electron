/**
 * Token 存取适配层。
 *
 * 与 `src/services/auth.ts` 的存储策略保持一致：
 * 优先使用 localStorage 持久化；不可用（SSR / 单测环境）时自动降级为内存 Map。
 * 通过 setTokenKey 可自定义存储键（如区分多账号体系）。
 */

interface KVStore {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

const memoryStore = new Map<string, string>()

function createStorage(): KVStore {
  try {
    if (typeof localStorage === 'undefined') throw new Error('no localStorage')
    const probe = '__token_probe__'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return {
      get: (k) => localStorage.getItem(k),
      set: (k, v) => {
        localStorage.setItem(k, v)
      },
      remove: (k) => {
        localStorage.removeItem(k)
      },
    }
  } catch {
    return {
      get: (k) => memoryStore.get(k) ?? null,
      set: (k, v) => {
        memoryStore.set(k, v)
      },
      remove: (k) => {
        memoryStore.delete(k)
      },
    }
  }
}

const store = createStorage()

let tokenKey = 'auth:token'

/** 自定义 token 存储键（需在 setToken 前调用） */
export function setTokenKey(key: string): void {
  tokenKey = key
}

/** 写入身份令牌（如 'Bearer xxx' 之外只存裸 token，注入时统一拼前缀） */
export function setToken(token: string): void {
  store.set(tokenKey, token)
}

/** 读取身份令牌 */
export function getToken(): string | null {
  return store.get(tokenKey)
}

/** 清除身份令牌 */
export function clearToken(): void {
  store.remove(tokenKey)
}
