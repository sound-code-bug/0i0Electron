import { getActiveSkillUserUid } from '@/services/local-skill-identity'
import { SYSTEM_PLUGINS, isSystemPluginEnabled } from '@/services/system-plugin-catalog'

export interface SystemPluginSkillSyncResult {
  synced: number
  removed: number
  error?: string
}

/** 将当前启用的系统插件同步为当前 UID 的本地 SKILL.md。 */
export async function syncSystemPluginSkillsToLocal(): Promise<SystemPluginSkillSyncResult> {
  const api = typeof window === 'undefined' ? undefined : window.skillTools
  if (!api?.syncSystemPlugins) {
    return { synced: 0, removed: 0, error: '当前环境不支持同步系统插件技能' }
  }
  const userUid = getActiveSkillUserUid()
  if (!userUid) {
    return { synced: 0, removed: 0, error: '当前用户 UID 尚未就绪' }
  }

  const enabled = SYSTEM_PLUGINS
    .filter((plugin) => isSystemPluginEnabled(plugin.key))
    .map((plugin) => ({
      key: plugin.key,
      label: plugin.label,
      description: plugin.description,
      tools: plugin.tools,
    }))

  try {
    const result = await api.syncSystemPlugins(enabled, userUid)
    if (!result.ok || !result.data) {
      return {
        synced: 0,
        removed: 0,
        error: result.error || '同步系统插件技能失败',
      }
    }
    return {
      synced: result.data.paths.length,
      removed: result.data.removed.length,
    }
  } catch (error) {
    return {
      synced: 0,
      removed: 0,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
