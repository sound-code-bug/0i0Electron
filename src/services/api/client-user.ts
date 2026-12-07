/**
 * 客户端用户 API。
 *
 * 对应后端路由（需要 customerAuth token）：
 * - GET  /client/users/info            当前用户信息
 * - PUT  /client/users/profile         更新昵称/头像
 * - POST /client/users/avatar          上传头像（返回 data.path）
 * - POST /client/users/change-password 修改密码
 *
 *
 * users/info 同时被路由守卫 AuthGuard 用于登录态校验：
 * - 每次路由跳转时调用，未登录（401 / 业务失败）则跳转登录页；
 * - 因此配置 skipUnauthorizedRedirect，401 交由守卫自行处理，避免全局拦截器重复跳转。
 */
import { get, put, post } from '@/utils/request'
import { upload } from '@/utils/request'
import type { ApiResult } from './index'

// ==================== 用户信息（/client/users/info） ====================

/** 成员等级枚举 */
export enum MemberLevel {
  /** 普通会员 */
  Normal = 1,
  /** 黄金会员 */
  Gold = 2,
  /** 铂金会员 */
  Platinum = 3,
  /** 钻石会员 */
  Diamond = 4,
}

/** 成员等级中文映射 */
export const MEMBER_LEVEL_LABELS: Record<number, string> = {
  [MemberLevel.Normal]: '普通会员',
  [MemberLevel.Gold]: '黄金会员',
  [MemberLevel.Platinum]: '铂金会员',
  [MemberLevel.Diamond]: '钻石会员',
}

/** 用户信息响应（/client/users/info 返回结构：status/info/data） */
export interface UserInfo {
  id: number
  /** 对外展示的用户 ID */
  uid: string
  /** 登录账号 */
  account: string
  /** 用户昵称 */
  user_nickname: string
  /** 兼容旧接口字段 */
  username?: string
  /** 用户手机 */
  user_mobile: string
  /** 手机号（与 user_mobile 等价） */
  mobile: string
  /** 邮箱 */
  email: string | null
  /** 用户头像 */
  user_pic: string
  /** 头像（与 user_pic 等价） */
  avatar: string
  /** 对话中使用的头像字（用户上传头像失败时的兜底） */
  profile_avatar_text?: string | null
  /** 对话全局身份描述 */
  profile_description?: string | null
  /** 性别：male=男 / female=女 / unknown=未知 */
  gender?: 'male' | 'female' | 'unknown'
  /** 会员等级 */
  member_level: number
  /** 组织归属 */
  company_master_id: number
  /** 积分 */
  points: number
  /** 微信 ClawBot 是否已绑定 */
  wechat_bound?: boolean
  /** 微信昵称 */
  wechat_nickname?: string | null
  /** 微信头像 */
  wechat_avatar?: string | null
  /** 创建时间 */
  created_at: string
  /** 最近登录时间 */
  last_login_at?: string | null
}

/** user/info 专用响应包装 */
export interface UserInfoResult {
  status: number
  info: string
  data: UserInfo
}

/**
 * 获取当前登录用户信息。
 *
 * 这里必须允许 401 触发全局会话清理：用户资料是判断账号是否仍然有效的
 * 最直接请求。之前跳过跳转后只把 userInfo 置空，侧栏仍按 session.user
 * 显示已登录，账号名则永远停在“加载账户资料中”。
 */
export function getUserInfo(): Promise<UserInfoResult> {
  return get('/client/users/info', undefined, {
    repeatable: true,
    // 校验失败静默处理，不弹全局错误提示；认证失败仍清理会话。
    skipErrorToast: true,
  })
}

/** 轻量级用户信息：仅用于路由守卫校验登录态，不阻塞页面渲染 */
export interface UserInfoLite {
  id: number
  account: string
  user_nickname: string
}

/** 获取轻量用户信息（用于 routing 守卫） */
export async function getUserInfoLite(): Promise<UserInfoLite | null> {
  try {
    const result = await getUserInfo()
    if (result.status === 200 && result.data) {
      return {
        id: result.data.id,
        account: result.data.account,
        user_nickname: result.data.user_nickname,
      }
    }
    return null
  } catch {
    return null
  }
}

// ==================== 个人资料更新 ====================

export interface ProfileUpdateRequest {
  user_nickname?: string
  /** 头像相对路径（后端字段名为 user_pic） */
  user_pic?: string
  /** 对话身份头像字 */
  profile_avatar_text?: string
  /** 对话全局身份描述 */
  profile_description?: string
  /** 性别：male / female / unknown */
  gender?: 'male' | 'female' | 'unknown'
}

export interface ChangePasswordRequest {
  oldPassword: string
  newPassword: string
}

export interface ProfileUpdateResult {
  status: number
  info: string
  data: UserInfo
}

/** 更新昵称 / 头像 */
export function updateProfile(params: ProfileUpdateRequest): Promise<ProfileUpdateResult> {
  return put<ProfileUpdateResult>('/client/users/profile', params)
}

/** 上传头像文件，返回头像路径 */
export function uploadAvatar(file: File): Promise<{ status: number; info: string; data: { path: string } }> {
  return upload('/client/users/avatar', file, { fieldName: 'file' })
}

/** 修改密码 */
export interface ChangePasswordResult {
  status: number
  info: string
  data: unknown
}

export function changePassword(params: ChangePasswordRequest): Promise<ChangePasswordResult> {
  return post<ChangePasswordResult>('/client/users/change-password', params)
}

// ==================== 绑定手机号 / 邮箱 ====================

export interface BindMobileRequest {
  mobile: string
  captchaUuid: string
  captcha: string
}

export interface BindEmailRequest {
  email: string
  captchaUuid: string
  captcha: string
}

export interface BindResult {
  status: number
  info: string
  data?: {
    mobile?: string
    email?: string
  }
}

/** 绑定手机号 */
export function bindMobile(params: BindMobileRequest): Promise<BindResult> {
  return post('/client/users/bind-mobile', params)
}

/** 绑定邮箱 */
export function bindEmail(params: BindEmailRequest): Promise<BindResult> {
  return post('/client/users/bind-email', params)
}

// ========== 微信 ClawBot 绑定 ==========

export interface BindWechatBotRequest {
  bot_token: string
  nickname?: string
  avatar?: string
}

export interface BindWechatBotResult {
  status: number
  info: string
  data?: {
    wechat_nickname?: string
    wechat_avatar?: string
    gateway_mode?: "local" | "server"
  }
}

/** 绑定微信 ClawBot 到当前平台账号 */
export function bindWechatBot(params: BindWechatBotRequest): Promise<BindWechatBotResult> {
  return post('/client/users/bind-wechat-bot', params)
}

/** 解绑微信 ClawBot */
export function unbindWechatBot(): Promise<ApiResult<null>> {
  return post('/client/users/unbind-wechat-bot')
}

/** 公众号网页授权链接结果（后端 result 结构：status/info/data） */
export interface WechatMpAuthUrlResult {
  status: number
  info: string
  data?: {
    url: string
    redirect_uri: string
  }
}

/** 生成公众号授权链接（需认证服务号 + 后台已配置网页授权域名） */
export function getWechatMpAuthUrl(): Promise<WechatMpAuthUrlResult> {
  return post<WechatMpAuthUrlResult>('/client/users/wechat-mp-auth-url')
}

// ==================== 邀请好友 ====================

export interface InviteOverview {
  bound_invite_code?: string
  code: string
  earned_points: number
  invited_count: number
  pending_count: number
  recharged_count: number
  records: InviteRecord[]
  reward_points: number
  reward_points_per_recharge: number
  share_url: string
}

export interface InviteRecord {
  id: string | number
  invitee_name: string
  recharge_status: 'pending' | 'recharged'
  registered_at: string
  reward_points: number
}

/** 获取邀请概览 */
export function getInviteOverview(identity?: {
  id?: number
  uid?: string
}): Promise<InviteOverview> {
  return get<InviteOverview>('/client/user/invite-overview', identity)
}

/** 绑定邀请码 */
export function bindInviteCode(
  inviteCode: string,
  identity?: { id?: number; uid?: string },
): Promise<InviteOverview> {
  return post<InviteOverview>('/client/user/invite-bind', {
    invite_code: inviteCode,
    ...identity,
  })
}
