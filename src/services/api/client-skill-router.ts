import { post } from '@/utils/request'

export interface SkillRouterCatalogItem {
  id: string
  name: string
  description: string
  kind: 'skill' | 'plugin'
}

export interface SkillRouterData {
  choice: string
  confidence: number
  source: 'decision' | 'degraded' | 'disabled' | 'empty-catalog'
  degraded: boolean
  elapsed_ms: number
}

interface SkillRouterResponse {
  code: number
  message: string
  data: SkillRouterData
}

/** 前置意图路由：只发送用户消息和技能摘要，不触发主模型。 */
export async function routeLocalSkill(
  message: string,
  catalog: SkillRouterCatalogItem[],
  timeoutMs = 3000,
): Promise<SkillRouterData> {
  const result = await post<SkillRouterResponse>(
    '/client/skills/route-local',
    { message, catalog, timeout_ms: timeoutMs },
    {
      timeout: timeoutMs + 500,
      repeatable: true,
      skipErrorToast: true,
      skipReport: true,
    },
  )
  if (result.code !== 0 || !result.data) {
    throw new Error(result.message || '技能路由失败')
  }
  return result.data
}
