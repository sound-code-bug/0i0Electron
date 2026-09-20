/**
 * 客户端认证 API（注册 / 登录 / 验证码）。
 *
 * 对应后端路由：
 * - POST /client/register  注册
 * - POST /client/login     登录
 * - GET  /captchaImage     图形验证码
 *
 * 无需登录态的公共接口（middleware: xSSFilter, cors）。
 */
import { get, post, getRequestConfig } from '@/utils/request'
import {
  clearClientRefreshToken,
  setClientRefreshToken,
  setClientToken,
} from './index'

export interface RegisterRequest {
  username: string
  password: string
  /** 确认密码（与 password 一致） */
  confirm_password: string
  nickname?: string
  /** 验证码 key */
  uuid?: string
  /** 验证码输入 */
  code?: string
}

export interface LoginRequest {
  username: string
  password: string
  /** 验证码 key */
  uuid?: string
  /** 验证码输入 */
  code?: string
}

export interface AuthUser {
  id: number
  uuid: string
  nickname: string
  avatar?: string
  username: string
  token: string
  createdAt: string
}

/** 登录 / 注册响应（后端统一结构：status=0 表示成功，info 为提示信息） */
export interface AuthResult {
  status: number
  info: string
  data: {
    token: string
    refresh_token?: string
    expires_in?: number
    is_new_user?: boolean
    user?: unknown
  }
}

export interface GoogleLoginRequest {
  /** Google Identity Services 返回的 ID Token */
  credential: string
}

/** 图形验证码响应 */
export interface CaptchaResult {
  status: number
  message: string
  info: string
  data: {
    /** 验证码唯一标识（提交时回传） */
    captchaUuid: string
    /** 验证码图片路径（可直接赋值给 img.src） */
    captchaUrl: string
  }
}

/**
 * 将后端返回的验证码相对路径转换为可直接赋值给 img.src 的地址。
 *
 * 后端返回如 `cacheImg/default/{uuid}`（相对路径），完整地址为 `${baseURL}/attach/{url}`：
 * - 本地开发：baseURL=http://localhost:8091/Api → http://localhost:8091/Api/attach/cacheImg/default/{uuid}
 * - 开发：baseURL=/Api → /Api/attach/cacheImg/...（走 Vite /Api 代理）
 *
 * 不能用 attachUrl（VITE_ATTACH_BASE_URL 无 /Api 段），否则本地开发拼出
 * http://localhost:8091/attach/... 会 404。
 */
function resolveCaptchaUrl(url: string): string {
  if (!url) return url
  // 绝对地址（http/https）或 data:/blob: 等完整地址，直接使用
  if (/^(blob:|data:|https?:|file:)/i.test(url)) return url
  const base = getRequestConfig().baseURL
  return `${base.replace(/\/$/, '')}/${url.replace(/^\/+/, '')}`
}

/** 获取图形验证码 */
export async function getCaptcha(): Promise<CaptchaResult> {
  const res = await get<CaptchaResult>('/client/captchaImage', undefined, {
    repeatable: true,
    skipErrorToast: true,
  })
  if (res.data?.captchaUrl) {
    res.data.captchaUrl = resolveCaptchaUrl(res.data.captchaUrl)
  }
  return res
}

/** 用户注册：成功后自动存储 token 到本地（注册即登录，与登录行为一致） */
export async function register(params: RegisterRequest): Promise<AuthResult> {
  const result = await post<AuthResult>('/client/register', params)
  if (result.status === 200) {
    setClientToken(result.data.token)
    if (result.data.refresh_token) {
      setClientRefreshToken(result.data.refresh_token)
    } else {
      clearClientRefreshToken()
    }
  }
  return result
}

/** 用户登录：成功后自动存储 token 到本地 */
export async function login(params: LoginRequest): Promise<AuthResult> {
  const result = await post<AuthResult>('/client/login', params)
  if (result.status === 200) {
    setClientToken(result.data.token)
    if (result.data.refresh_token) {
      setClientRefreshToken(result.data.refresh_token)
    } else {
      clearClientRefreshToken()
    }
  }
  return result
}

/** Google 登录：后端校验 ID Token，并返回平台 access token */
export async function loginWithGoogle(params: GoogleLoginRequest): Promise<AuthResult> {
  const result = await post<AuthResult>('/client/login/google', params)
  if (result.status === 200) {
    setClientToken(result.data.token)
    if (result.data.refresh_token) {
      setClientRefreshToken(result.data.refresh_token)
    } else {
      clearClientRefreshToken()
    }
  }
  return result
}
