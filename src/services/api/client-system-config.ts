import { get } from '@/utils/request'

export interface SystemConfig {
  id?: number
  domain?: string
  site_name?: string
  favicon?: string
  version?: string
  beian?: string
  copyright?: string
  logo_title?: string
  logo_icon?: string
  loading_text?: string
  allow_types?: string[]
  allow_size?: number
}

export interface SystemConfigResponse {
  status: number
  info: string
  data: SystemConfig
}

/**
 * 客户端站点配置接口，与后台管理端 /system-config 完全分离。
 */
export async function getSystemConfig(): Promise<SystemConfig> {
  const response = await get<SystemConfigResponse>(
    '/client/system-config',
    undefined,
    {
      // 公开接口：站点配置未登录也要加载
      skipAuth: true,
      repeatable: true,
      skipErrorToast: true,
      unwrapResponse: false,
    },
  )

  return response?.data ?? (response as unknown as SystemConfig) ?? {}
}
