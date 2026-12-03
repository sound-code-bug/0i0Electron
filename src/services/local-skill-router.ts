import type { ToolResultPayload } from '@/services/api/client-chat'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

/**
 * 本地技能只有一条路径：模型按需调用 load_local_skill 读取完整 SKILL.md。
 *
 * 曾经还有一条「发请求前先让小模型预路由技能」的路径（prepareLocalSkillRouting +
 * /client/skills/route-local），已删除：它要求置信度 0.8 以上才触发，大多数消息
 * 都不命中，却要在每次发送前多等一次串行路由；真正命中时也和下面的按需加载
 * 拿到同样的正文。保留它只会让首字延迟多几秒。
 */

/**
 * @deprecated 已并入渐进式能力目录的 LOAD_SKILL_TOOL
 * （`@/services/progressive-catalog`，名字 `load_skill`，额外支持 references/ 子文件）。
 *
 * 这里保留旧定义只是为了让还没迁走的能力组、tool-catalog、tool-id-map 继续编译；
 * 新代码不要再引用它，对话请求里下发的已经是 load_skill。
 */
export const LOCAL_SKILL_TOOL = {
  type: 'function',
  function: {
    name: 'load_local_skill',
    description:
      '读取客户端本地技能注册表中某个技能的完整 SKILL.md。'
      + '只有当前消息明确匹配技能目录中的条目时才调用；返回正文后严格按正文执行。',
    parameters: {
      type: 'object',
      properties: {
        skill_id: {
          type: 'string',
          description: '本地技能目录中列出的 id',
        },
      },
      required: ['skill_id'],
    },
  },
} as const

export async function executeLoadLocalSkillTool(call: {
  tool_call_id: string
  name: string
  arguments: string
}): Promise<ToolResultPayload> {
  const done = (payload: Record<string, unknown>): ToolResultPayload => ({
    tool_call_id: call.tool_call_id,
    name: call.name,
    arguments: call.arguments || '{}',
    content: JSON.stringify(payload),
  })

  let skillId = ''
  try {
    const parsed = JSON.parse(call.arguments || '{}') as { skill_id?: unknown }
    skillId = String(parsed.skill_id ?? '').trim()
  } catch {
    return done({ ok: false, error: '工具参数不是合法 JSON' })
  }
  if (!skillId) return done({ ok: false, error: '缺少 skill_id' })

  const api = typeof window === 'undefined' ? undefined : window.skillTools
  const userUid = getActiveSkillUserUid()
  if (!api?.loadRegistrySkill || !userUid) {
    return done({ ok: false, error: '本地技能注册表仅在桌面客户端可用' })
  }
  try {
    const result = await api.loadRegistrySkill(skillId, userUid)
    if (!result.ok || !result.data) {
      return done({ ok: false, error: result.error || '读取技能失败' })
    }
    const skill = result.data
    return done({
      ok: true,
      id: skill.id,
      name: skill.name,
      description: skill.desc,
      path: skill.path,
      directory: skill.directory,
      resources: skill.resources,
      content: skill.content,
    })
  } catch (error) {
    return done({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
