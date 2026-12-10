import type {
  LocalSkillPayload,
  SystemPluginSkillPayload,
} from '@/types/skill-tools'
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
 * 把后端启用的系统插件同步成本地 plugins/<key>/plugin.json 与 tools/<name>.json。
 *
 * 后端停用或删除插件后，下一次同步会把对应的系统副本删掉（source: system /
 * managed_by: system-plugin），桌面端就不会继续显示后台已经下线的能力。
 */
export async function syncLocalSystemPlugins(
  plugins: SystemPluginSkillPayload[],
): Promise<string> {
  if (typeof window === 'undefined' || !window.skillTools) return ''
  const userUid = getActiveSkillUserUid()
  if (!userUid) return ''
  try {
    const result = await window.skillTools.syncSystemPlugins(
      Array.isArray(plugins) ? plugins : [],
      userUid,
    )
    return result.ok ? '' : result.error || '同步系统插件失败'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
/**
 * 按服务端返回的技能 ID 清掉本地残留副本。
 *
 * 后台把技能删掉时本地不会收到通知，文件会一直留着；
 * 每次拉「已安装技能」后对齐一次，桌面上就不再出现后台已经删掉的内容。
 */
export async function pruneLocalSkills(keepSkillIds: number[]): Promise<string> {
  if (typeof window === 'undefined' || !window.skillTools) {
    return ''
  }
  const userUid = getActiveSkillUserUid()
  if (!userUid) return ''
  try {
    const result = await window.skillTools.pruneLocal(keepSkillIds, userUid)
    if (!result.ok) return result.error || '清理本地 Skill 失败'
    if ((result.data?.removed ?? []).length > 0) {
      await refreshLocalSkillRegistry()
    }
    return ''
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
