/**
 * Token 存取适配层（仅内存缓存）。
 *
 * access token 不再明文落 localStorage：持久化由主进程 safeStorage 加密存储
 * （electron/main/auth-tokens.ts）负责，渲染层启动时经 IPC 加载进这里的内存
 * 缓存，请求拦截器同步读内存。setToken / clearToken 会顺带经 IPC 回写主进程，
 * 保证任何调用方单独写 token 时也能持久化；api 层做 access+refresh+到期时间
 * 原子更新时传 { persist: false } 后自行一次性回写。
 *
 * 非 Electron 环境（Web 调试）没有主进程加密存储，令牌只活在内存里，
 * 刷新页面即需重新登录——绝不降级为 localStorage 明文。
 */

let memoryToken: string | null = null

/**
 * 旧版 localStorage 存储键。仅用于 api 层首次启动迁移时定位旧明文，
 * 新代码不再往这个键写入任何东西。
 */
let tokenKey = 'auth:token'

/** 自定义旧版 token 存储键（迁移定位用，需在迁移前调用） */
export function setTokenKey(key: string): void {
  tokenKey = key
}

export function getTokenKey(): string {
  return tokenKey
}

/** 启动水合：api 层注册的「从主进程加载令牌」任务，请求发出前必须等它完成。 */
type TokenHydrationHandler = () => Promise<void>
let hydrationHandler: TokenHydrationHandler | null = null
let hydrationPromise: Promise<void> | null = null

export function setTokenHydrationHandler(
  handler: TokenHydrationHandler | null,
): void {
  hydrationHandler = handler
  hydrationPromise = null
}

/** 等待启动水合完成（幂等；水合失败也不阻断请求，拦截器按无 token 处理）。 */
export function ensureTokenHydrated(): Promise<void> {
  if (!hydrationHandler) return Promise.resolve()
  if (!hydrationPromise) {
    hydrationPromise = Promise.resolve()
      .then(() => hydrationHandler?.())
      .then(
        () => undefined,
        () => undefined,
      )
  }
  return hydrationPromise
}

function persistAccessToken(token: string | null): void {
  try {
    const api = (globalThis as { window?: Window }).window?.authTokens
    void api?.set({ accessToken: token }).catch(() => {
      /* 主进程加密不可用时只保留内存会话，不回退明文存储 */
    })
  } catch {
    /* 非 Electron 环境忽略 */
  }
}

/** 写入身份令牌（只存裸 token，注入时统一拼 Bearer 前缀） */
export function setToken(
  token: string,
  options?: { persist?: boolean },
): void {
  memoryToken = token || null
  if (options?.persist !== false) persistAccessToken(memoryToken)
}

/** 读取身份令牌（内存缓存，同步） */
export function getToken(): string | null {
  return memoryToken
}

/** 清除身份令牌 */
export function clearToken(options?: { persist?: boolean }): void {
  memoryToken = null
  if (options?.persist !== false) persistAccessToken(null)
}
