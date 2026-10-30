import type { LocalSkillPayload } from '@/types/skill-tools'

export interface LocalSkillSaveResult {
  path?: string
  error?: string
}

export async function saveLocalSkill(
  payload: LocalSkillPayload,
): Promise<LocalSkillSaveResult> {
  if (typeof window === 'undefined' || !window.skillTools) {
    return { error: '当前环境不支持写入本地 Skill 目录' }
  }
  try {
    const result = await window.skillTools.saveLocal(payload)
    return result.ok
      ? { path: result.data?.path }
      : { error: result.error || '保存本地 Skill 失败' }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function deleteLocalSkill(skillId: number): Promise<string> {
  if (typeof window === 'undefined' || !window.skillTools) {
    return '当前环境不支持管理本地 Skill 目录'
  }
  try {
    const result = await window.skillTools.deleteLocal(skillId)
    return result.ok ? '' : result.error || '删除本地 Skill 失败'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
