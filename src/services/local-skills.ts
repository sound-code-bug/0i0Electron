import type { LocalSkillPayload } from '@/types/skill-tools'
import { getActiveSkillUserUid } from '@/services/local-skill-identity'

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
  const userUid = getActiveSkillUserUid()
  if (!userUid) return { error: '缺少当前用户 UID，无法写入技能目录' }
  try {
    const result = await window.skillTools.saveLocal(payload, userUid)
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
  const userUid = getActiveSkillUserUid()
  if (!userUid) return '缺少当前用户 UID，无法删除技能目录'
  try {
    const result = await window.skillTools.deleteLocal(skillId, userUid)
    return result.ok ? '' : result.error || '删除本地 Skill 失败'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/**
 * 写入/删除后主动让主进程重扫。
 *
 * Windows 递归文件监听在“快速新建目录后立刻写文件”时可能合并或丢失事件，
 * 因此不能只依赖 fs.watch；显式刷新可保证 UI 收到 added/changed/unlinked。
 */
export async function refreshLocalSkillRegistry(): Promise<string> {
  if (typeof window === 'undefined' || !window.skillTools) {
    return '当前环境不支持刷新本地 Skill 注册表'
  }
  const userUid = getActiveSkillUserUid()
  if (!userUid) return '缺少当前用户 UID，无法刷新技能注册表'
  try {
    const result = await window.skillTools.refreshRegistry(userUid)
    return result.ok ? '' : result.error || '刷新本地 Skill 注册表失败'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
