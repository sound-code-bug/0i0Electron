/**
 * 登录令牌的本机加密存储（渲染进程接口）。
 *
 * 明文只存在于主进程 safeStorage 密文与渲染进程内存缓存中，不落 localStorage。
 */
export interface AuthTokenSession {
  accessToken: string | null
  refreshToken: string | null
  /** access token 到期时间（毫秒时间戳），未知为 null */
  expiresAt: number | null
}

export interface AuthTokensApi {
  /** 启动时加载已保存的令牌会话 */
  get(): Promise<AuthTokenSession>
  /** partial 更新：只覆盖传入字段，传 null 清除该字段 */
  set(partial: Partial<AuthTokenSession>): Promise<{ saved: boolean }>
  /** 清除全部令牌（登出 / 登录失效） */
  clear(): Promise<{ cleared: boolean }>
}
