/**
 * 认证逻辑层（纯 TypeScript，无 React 依赖，可在 Node 测试环境直接运行）
 *
 * 职责划分：
 * - 输入格式校验：手机号 / 邮箱 / 用户名 / 验证码
 * - 密码强度校验、密码/账号脱敏
 * - 短信 / 邮箱验证码：发送冷却、有效期、尝试次数限制（防刷）
 * - 密码登录：失败次数限制与临时锁定（防暴力破解）
 * - 注册、忘记密码重置
 * - 第三方（微信 / Google）OAuth 授权回调解析与账号绑定
 *
 * 存储：优先使用 localStorage 持久化；不可用（SSR / 单测环境）时自动降级为内存 Map。
 * 网络：所有对外接口通过 simulateNetwork 模拟异步请求耗时，便于后续无缝接入真实后端。
 */

/** ---------- 存储适配 ---------- */

interface KVStore {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

const memoryStore = new Map<string, string>()

export function createStorage(): KVStore {
  try {
    if (typeof localStorage === 'undefined') throw new Error('no localStorage')
    const probe = '__auth_probe__'
    localStorage.setItem(probe, '1')
    localStorage.removeItem(probe)
    return {
      get: (k) => localStorage.getItem(k),
      set: (k, v) => localStorage.setItem(k, v),
      remove: (k) => localStorage.removeItem(k),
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

/** 清空本地认证数据（测试用 / 设置中「清除登录数据」） */
export function resetAuthStore(): void {
  memoryStore.clear()
  const keys: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('auth:')) keys.push(k)
    }
  } catch {
    /* ignore */
  }
  keys.forEach((k) => store.remove(k))
}

/** ---------- 常量 ---------- */

export const PHONE_REGEX = /^1[3-9]\d{9}$/
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const USERNAME_REGEX = /^[A-Za-z0-9_]{3,20}$/
export const VERIFY_CODE_REGEX = /^\d{6}$/

/** 验证码有效期 5 分钟 */
export const CODE_TTL_MS = 5 * 60 * 1000
/** 验证码发送冷却 60 秒 */
export const CODE_COOLDOWN_MS = 60 * 1000
/** 验证码最大尝试次数，超过后作废 */
export const MAX_CODE_ATTEMPTS = 5
/** 登录最大失败次数 */
export const MAX_LOGIN_ATTEMPTS = 5
/** 登录锁定时长 15 分钟 */
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000

/** 内置演示账号（可直接登录） */
export const DEMO_ACCOUNT = '13800000000'
export const DEMO_PASSWORD = 'Story@1234'

/** ---------- 格式校验 ---------- */

export type AccountType = 'phone' | 'email' | 'username'

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value)
}

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value)
}

export function isValidUsername(value: string): boolean {
  return USERNAME_REGEX.test(value)
}

/** 判断账号类型：手机号 / 邮箱 / 用户名 */
export function getAccountType(value: string): AccountType {
  const v = value.trim()
  if (PHONE_REGEX.test(v)) return 'phone'
  if (EMAIL_REGEX.test(v)) return 'email'
  if (USERNAME_REGEX.test(v)) return 'username'
  return 'username'
}

export function isValidAccount(value: string): boolean {
  const v = value.trim()
  return PHONE_REGEX.test(v) || EMAIL_REGEX.test(v) || USERNAME_REGEX.test(v)
}

export function isValidCode(value: string): boolean {
  return VERIFY_CODE_REGEX.test(value.trim())
}

/** ---------- 密码强度 ---------- */

export interface PasswordChecks {
  length: boolean
  caseMix: boolean
  digit: boolean
  special: boolean
}

export interface PasswordStrength {
  /** 0-4，通过的规则数 */
  score: number
  level: 'weak' | 'medium' | 'strong' | 'excellent'
  message: string
  checks: PasswordChecks
}

/** 密码强度规则：≥8 位 / 大小写混合 / 含数字 / 含特殊字符 */
export function checkPasswordStrength(password: string): PasswordStrength {
  const checks: PasswordChecks = {
    length: password.length >= 8,
    caseMix: /[a-z]/.test(password) && /[A-Z]/.test(password),
    digit: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  }
  const score = Number(checks.length) + Number(checks.caseMix) + Number(checks.digit) + Number(checks.special)
  const level = score <= 1 ? 'weak' : score === 2 ? 'medium' : score === 3 ? 'strong' : 'excellent'
  const message =
    level === 'weak'
      ? '密码强度较弱，建议至少 8 位并包含大小写字母与数字'
      : level === 'medium'
        ? '密码强度一般，建议加入大小写字母与特殊字符'
        : level === 'strong'
          ? '密码强度良好'
          : '密码强度高'
  return { score, level, message, checks }
}

/** ---------- 脱敏 ---------- */

/** 通用脱敏：保留首尾 keepHead/keepTail 位，中间以 * 填充 */
export function maskSecret(value: string, keepHead = 1, keepTail = 1): string {
  if (value.length <= keepHead + keepTail) {
    return value.slice(0, keepHead) + '*'.repeat(Math.max(1, value.length - keepHead))
  }
  return value.slice(0, keepHead) + '*'.repeat(value.length - keepHead - keepTail) + value.slice(-keepTail)
}

/** 手机号脱敏：138****5678 */
export function maskPhone(phone: string): string {
  return phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2')
}

/** 邮箱脱敏：zhang***@example.com */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@')
  if (!domain) return maskSecret(email, 1, 1)
  return `${name.slice(0, 3)}***@${domain}`
}

/** 按账号类型脱敏展示（用于"已向 xxx 发送验证码"等提示） */
export function maskAccount(account: string): string {
  const v = account.trim()
  if (PHONE_REGEX.test(v)) return maskPhone(v)
  if (EMAIL_REGEX.test(v)) return maskEmail(v)
  return v
}

/** ---------- 网络模拟 ---------- */

/**
 * 模拟网络请求（延迟 + 随机失败）。
 * 可通过传入 failureRate 模拟网络异常场景；真实接入时替换为 fetch/axios 即可。
 */
export function simulateNetwork<T>(
  handler: () => T | Promise<T>,
  opts: { minMs?: number; maxMs?: number; failureRate?: number } = {},
): Promise<T> {
  const { minMs = 200, maxMs = 600, failureRate = 0 } = opts
  return new Promise((resolve, reject) => {
    const delay = minMs + Math.random() * Math.max(0, maxMs - minMs)
    setTimeout(() => {
      if (failureRate > 0 && Math.random() < failureRate) {
        reject(new Error('网络异常，请检查网络连接后重试'))
        return
      }
      resolve(handler())
    }, delay)
  })
}

/** ---------- 验证码发送 / 校验（防刷） ---------- */

export interface CodeResult {
  ok: boolean
  code: 'ok' | 'invalid_account' | 'rate_limited' | 'network_error'
  message: string
  /** 剩余冷却毫秒数（rate_limited 时存在） */
  cooldownMs?: number
  /** 演示模式下返回的验证码，便于测试填写 */
  devCode?: string
}

interface StoredCode {
  code: string
  expiresAt: number
  cooldownUntil: number
  attempts: number
}

const codeKey = (account: string) => `auth:code:${account}`

function readStoredCode(account: string): StoredCode | null {
  const raw = store.get(codeKey(account))
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredCode
  } catch {
    return null
  }
}

function writeStoredCode(account: string, data: StoredCode): void {
  store.set(codeKey(account), JSON.stringify(data))
}

export function getCodeCooldown(account: string): number {
  const stored = readStoredCode(account)
  if (!stored) return 0
  return Math.max(0, stored.cooldownUntil - Date.now())
}

/**
 * 发送短信 / 邮箱验证码：
 * 1. 账号格式校验（sms 需手机号、email 需邮箱）
 * 2. 冷却期校验（60 秒内不允许重复发送，防刷）
 * 3. 模拟网络请求 → 生成 6 位验证码并存储（有效期 5 分钟）
 */
export async function requestVerifyCode(
  account: string,
  channel: 'sms' | 'email' = 'sms',
  failureRate = 0,
): Promise<CodeResult> {
  const v = account.trim()
  if (channel === 'sms' && !isValidPhone(v)) {
    return { ok: false, code: 'invalid_account', message: '手机号格式不正确，请输入 11 位大陆手机号' }
  }
  if (channel === 'email' && !isValidEmail(v)) {
    return { ok: false, code: 'invalid_account', message: '邮箱格式不正确，请输入有效的邮箱地址' }
  }

  const remaining = getCodeCooldown(v)
  if (remaining > 0) {
    return {
      ok: false,
      code: 'rate_limited',
      message: `发送过于频繁，请 ${Math.ceil(remaining / 1000)} 秒后再试`,
      cooldownMs: remaining,
    }
  }

  try {
    return await simulateNetwork(() => {
      const code = String(Math.floor(100000 + Math.random() * 900000))
      writeStoredCode(v, {
        code: hashSecret(code),
        expiresAt: Date.now() + CODE_TTL_MS,
        cooldownUntil: Date.now() + CODE_COOLDOWN_MS,
        attempts: 0,
      })
      return {
        ok: true,
        code: 'ok' as const,
        message: `验证码已发送至${channel === 'sms' ? maskPhone(v) : maskEmail(v)}（演示环境直接展示）`,
        devCode: code,
      }
    }, { failureRate })
  } catch (err) {
    return { ok: false, code: 'network_error', message: err instanceof Error ? err.message : '验证码发送失败' }
  }
}

/**
 * 校验验证码：
 * - 不存在 / 已过期 → 失败
 * - 连续错误超过 MAX_CODE_ATTEMPTS 次 → 作废并提示重新获取
 */
export function verifyCode(account: string, code: string): boolean {
  const v = account.trim()
  const stored = readStoredCode(v)
  if (!stored) return false
  if (Date.now() > stored.expiresAt) {
    store.remove(codeKey(v))
    return false
  }
  if (hashSecret(code.trim()) !== stored.code) {
    stored.attempts += 1
    if (stored.attempts >= MAX_CODE_ATTEMPTS) {
      store.remove(codeKey(v))
    } else {
      writeStoredCode(v, stored)
    }
    return false
  }
  store.remove(codeKey(v))
  return true
}

/** ---------- 登录防刷（失败次数限制 + 锁定） ---------- */

interface LoginState {
  attempts: number
  lockedUntil: number
}

const loginKey = (account: string) => `auth:login:${account}`

function readLoginState(account: string): LoginState {
  const raw = store.get(loginKey(account))
  if (!raw) return { attempts: 0, lockedUntil: 0 }
  try {
    return JSON.parse(raw) as LoginState
  } catch {
    return { attempts: 0, lockedUntil: 0 }
  }
}

/** 返回剩余锁定毫秒数；未锁定时返回 0 */
export function getLoginLockRemaining(account: string): number {
  const st = readLoginState(account)
  if (st.lockedUntil === 0) return 0
  const remain = st.lockedUntil - Date.now()
  if (remain <= 0) {
    store.remove(loginKey(account))
    return 0
  }
  return remain
}

export function recordLoginFailure(account: string): void {
  const v = account.trim()
  const st = readLoginState(v)
  st.attempts += 1
  if (st.attempts >= MAX_LOGIN_ATTEMPTS) {
    st.lockedUntil = Date.now() + LOGIN_LOCKOUT_MS
    st.attempts = 0
  }
  store.set(loginKey(v), JSON.stringify(st))
}

export function resetLoginFailures(account: string): void {
  store.remove(loginKey(account.trim()))
}

/** ---------- 本地演示用户 ---------- */

export interface DemoUser {
  account: string
  passwordHash: string
  nickname: string
  avatar?: string
  provider?: 'wechat' | 'google'
  providerId?: string
  createdAt: number
}

const usersKey = 'auth:users'

function readUsers(): DemoUser[] {
  const raw = store.get(usersKey)
  if (!raw) return []
  try {
    return JSON.parse(raw) as DemoUser[]
  } catch {
    return []
  }
}

function writeUsers(users: DemoUser[]): void {
  store.set(usersKey, JSON.stringify(users))
}

export function findUserByAccount(account: string): DemoUser | null {
  const v = account.trim()
  const users = readUsers()
  // 允许手机号 / 邮箱 / 用户名任一形式匹配
  return users.find((u) => u.account === v || u.account.toLowerCase() === v.toLowerCase()) ?? null
}

export function findUserByProvider(provider: string, providerId: string): DemoUser | null {
  const users = readUsers()
  return users.find((u) => u.provider === provider && u.providerId === providerId) ?? null
}

export function getDemoUsers(): DemoUser[] {
  return readUsers()
}

/** 内置演示账号密码的简单校验 */
export function isBuiltinDemoAccount(account: string, password: string): boolean {
  const v = account.trim()
  return v === DEMO_ACCOUNT && password === DEMO_PASSWORD
}

/** ---------- 密码登录 ---------- */

export interface LoginResult {
  ok: boolean
  code:
    | 'ok'
    | 'invalid_account'
    | 'invalid_password'
    | 'wrong_password'
    | 'account_not_found'
    | 'locked'
    | 'network_error'
  message: string
  /** locked 时返回剩余锁定毫秒数 */
  lockRemainingMs?: number
  user?: DemoUser
}

export async function loginWithPassword(input: {
  account: string
  password: string
  failureRate?: number
}): Promise<LoginResult> {
  const account = input.account.trim()

  if (!isValidAccount(account)) {
    return { ok: false, code: 'invalid_account', message: '请输入正确的手机号、邮箱或用户名' }
  }
  if (!input.password) {
    return { ok: false, code: 'invalid_password', message: '请输入密码' }
  }

  // 防暴力破解：先查锁定状态
  const remaining = getLoginLockRemaining(account)
  if (remaining > 0) {
    return {
      ok: false,
      code: 'locked',
      message: `登录尝试次数过多，账号已锁定，请 ${Math.ceil(remaining / 60000)} 分钟后再试`,
      lockRemainingMs: remaining,
    }
  }

  try {
    return await simulateNetwork(
      () => {
        const user = findUserByAccount(account)
        const matched =
          (user && user.passwordHash === hashSecret(input.password)) || isBuiltinDemoAccount(account, input.password)

        if (!matched) {
          recordLoginFailure(account)
          const remain = getLoginLockRemaining(account)
          if (remain > 0) {
            return {
              ok: false,
              code: 'locked' as const,
              message: `登录失败次数过多，账号已锁定，请 ${Math.ceil(remain / 60000)} 分钟后再试`,
              lockRemainingMs: remain,
            }
          }
          return { ok: false, code: 'wrong_password' as const, message: '账号或密码错误，请重试' }
        }

        resetLoginFailures(account)
        const resolvedUser: DemoUser =
          user ??
          ({
            account: DEMO_ACCOUNT,
            passwordHash: hashSecret(DEMO_PASSWORD),
            nickname: '演示用户',
            avatar: undefined,
            createdAt: Date.now(),
          } as DemoUser)
        return { ok: true, code: 'ok' as const, message: '登录成功', user: resolvedUser }
      },
      { failureRate: input.failureRate },
    )
  } catch (err) {
    return { ok: false, code: 'network_error', message: err instanceof Error ? err.message : '网络异常，登录失败' }
  }
}

/** ---------- 注册 ---------- */

export interface RegisterResult {
  ok: boolean
  code:
    | 'ok'
    | 'invalid_account'
    | 'invalid_code'
    | 'code_expired'
    | 'account_exists'
    | 'weak_password'
    | 'invalid_password'
    | 'wrong_password'
    | 'network_error'
  message: string
  user?: DemoUser
}

export async function registerWithCode(input: {
  account: string
  code: string
  password: string
  nickname?: string
  failureRate?: number
}): Promise<RegisterResult> {
  const account = input.account.trim()

  if (!isValidAccount(account)) {
    return { ok: false, code: 'invalid_account', message: '请输入正确的手机号、邮箱或用户名' }
  }
  if (!isValidCode(input.code)) {
    return { ok: false, code: 'invalid_code', message: '验证码格式不正确，请输入 6 位数字' }
  }
  const strength = checkPasswordStrength(input.password)
  if (strength.score < 3) {
    return { ok: false, code: 'weak_password', message: strength.message }
  }
  if (findUserByAccount(account)) {
    return { ok: false, code: 'account_exists', message: '该账号已注册，请直接登录' }
  }
  if (!verifyCode(account, input.code)) {
    const stored = readStoredCode(account)
    const expired = !stored || Date.now() > stored.expiresAt
    return {
      ok: false,
      code: expired ? 'code_expired' : 'invalid_code',
      message: expired ? '验证码已过期，请重新获取' : '验证码错误，请重新输入',
    }
  }

  try {
    return await simulateNetwork(
      () => {
        const user: DemoUser = {
          account,
          passwordHash: hashSecret(input.password),
          nickname: input.nickname?.trim() || `用户${account.slice(-4)}`,
          createdAt: Date.now(),
        }
        writeUsers([...readUsers(), user])
        return { ok: true, code: 'ok' as const, message: '注册成功，已自动登录', user }
      },
      { failureRate: input.failureRate },
    )
  } catch (err) {
    return { ok: false, code: 'network_error', message: err instanceof Error ? err.message : '注册失败，请重试' }
  }
}

/** ---------- 忘记密码（重置） ---------- */

export interface ResetResult {
  ok: boolean
  code: 'ok' | 'invalid_account' | 'invalid_code' | 'code_expired' | 'account_not_found' | 'weak_password' | 'network_error'
  message: string
}

export async function resetPassword(input: {
  account: string
  code: string
  newPassword: string
  failureRate?: number
}): Promise<ResetResult> {
  const account = input.account.trim()

  if (!isValidAccount(account)) {
    return { ok: false, code: 'invalid_account', message: '请输入正确的手机号、邮箱或用户名' }
  }
  if (!isValidCode(input.code)) {
    return { ok: false, code: 'invalid_code', message: '验证码格式不正确，请输入 6 位数字' }
  }
  const strength = checkPasswordStrength(input.newPassword)
  if (strength.score < 3) {
    return { ok: false, code: 'weak_password', message: strength.message }
  }
  if (!findUserByAccount(account) && !isBuiltinDemoAccount(account, '')) {
    return { ok: false, code: 'account_not_found', message: '该账号未注册，请先注册' }
  }
  if (!verifyCode(account, input.code)) {
    const stored = readStoredCode(account)
    const expired = !stored || Date.now() > stored.expiresAt
    return {
      ok: false,
      code: expired ? 'code_expired' : 'invalid_code',
      message: expired ? '验证码已过期，请重新获取' : '验证码错误，请重新输入',
    }
  }

  try {
    return await simulateNetwork(
      () => {
        const users = readUsers()
        const idx = users.findIndex((u) => u.account === account)
        if (idx >= 0) {
          users[idx] = { ...users[idx], passwordHash: hashSecret(input.newPassword) }
          writeUsers(users)
        }
        return { ok: true, code: 'ok' as const, message: '密码重置成功，请使用新密码登录' }
      },
      { failureRate: input.failureRate },
    )
  } catch (err) {
    return { ok: false, code: 'network_error', message: err instanceof Error ? err.message : '密码重置失败，请重试' }
  }
}

/** ---------- 第三方 OAuth 登录与账号绑定 ---------- */

export type OAuthProviderId = 'wechat' | 'google'

export interface OAuthProfile {
  provider: OAuthProviderId
  providerId: string
  nickname: string
  avatar?: string
}

/** 模拟 OAuth 授权回调：由授权服务器返回用户信息（真实场景由服务端 code 换 token 后下发） */
export async function simulateOAuthAuthorize(
  provider: OAuthProviderId,
  approved: boolean,
  failureRate = 0,
): Promise<OAuthProfile | null> {
  if (!approved) return null
  try {
    return await simulateNetwork(
      () => {
        const rand = Math.floor(100000 + Math.random() * 900000)
        return {
          provider,
          providerId: `${provider}_${rand}`,
          nickname:
            provider === 'wechat' ? `微信用户${String(rand).slice(-4)}` : `Google 用户${String(rand).slice(-4)}`,
          avatar: undefined,
        }
      },
      { minMs: 300, maxMs: 900, failureRate },
    )
  } catch {
    throw new Error('授权服务异常，请稍后重试')
  }
}

export interface OAuthLoginResult {
  ok: boolean
  code: 'ok' | 'bound_login' | 'not_bound' | 'network_error'
  message: string
  user?: DemoUser
  profile?: OAuthProfile
}

/** 第三方登录入口：已绑定 → 直接登录；未绑定 → 返回 not_bound 进入绑定流程 */
export async function loginWithOAuth(profile: OAuthProfile): Promise<OAuthLoginResult> {
  const bound = findUserByProvider(profile.provider, profile.providerId)
  if (bound) {
    return { ok: true, code: 'bound_login', message: `欢迎回来，${bound.nickname}`, user: bound }
  }
  return { ok: false, code: 'not_bound', message: '该第三方账号尚未绑定，请完成绑定', profile }
}

/** 绑定已有账号（输入账号密码校验）或创建新账号 */
export async function bindOAuthAccount(input: {
  profile: OAuthProfile
  account: string
  password?: string
  mode: 'link' | 'create'
  failureRate?: number
}): Promise<RegisterResult> {
  const account = input.account.trim()
  const { profile } = input

  try {
    return await simulateNetwork(
      () => {
        if (input.mode === 'link') {
          if (!input.password) {
            return { ok: false, code: 'invalid_password' as const, message: '请输入密码以验证账号归属' }
          }
          const user = findUserByAccount(account)
          const matched =
            (user && user.passwordHash === hashSecret(input.password)) ||
            isBuiltinDemoAccount(account, input.password ?? '')
          if (!matched) {
            return { ok: false, code: 'wrong_password' as const, message: '账号或密码错误，无法完成绑定' }
          }
          const target: DemoUser =
            user ??
            ({
              account: DEMO_ACCOUNT,
              passwordHash: hashSecret(DEMO_PASSWORD),
              nickname: '演示用户',
              createdAt: Date.now(),
            } as DemoUser)
          if (findUserByProvider(profile.provider, profile.providerId)) {
            return { ok: false, code: 'account_exists' as const, message: '该第三方账号已绑定其他账号' }
          }
          const merged: DemoUser = { ...target, provider: profile.provider, providerId: profile.providerId }
          writeUsers(readUsers().map((u) => (u.account === target.account ? merged : u)))
          return { ok: true, code: 'ok' as const, message: '绑定成功，已登录', user: merged }
        }

        // mode === 'create'：使用第三方资料创建新账号
        if (!isValidAccount(account)) {
          return { ok: false, code: 'invalid_account' as const, message: '请输入正确的手机号、邮箱或用户名' }
        }
        if (findUserByAccount(account)) {
          return { ok: false, code: 'account_exists' as const, message: '该账号已存在，请选择「绑定已有账号」' }
        }
        const user: DemoUser = {
          account,
          passwordHash: '',
          nickname: profile.nickname,
          avatar: profile.avatar,
          provider: profile.provider,
          providerId: profile.providerId,
          createdAt: Date.now(),
        }
        writeUsers([...readUsers(), user])
        return { ok: true, code: 'ok' as const, message: '创建成功，已登录', user }
      },
      { failureRate: input.failureRate },
    )
  } catch (err) {
    return { ok: false, code: 'network_error', message: err instanceof Error ? err.message : '绑定失败，请重试' }
  }
}

/** ---------- 简单哈希（仅用于本地演示；真实项目应在服务端使用 bcrypt/argon2） ---------- */

export function hashSecret(value: string): string {
  let h = 5381
  for (let i = 0; i < value.length; i++) {
    h = ((h << 5) + h + value.charCodeAt(i)) | 0
  }
  return `h${(h >>> 0).toString(36)}_${value.length}`
}
