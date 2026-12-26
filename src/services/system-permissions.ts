import { useSyncExternalStore } from 'react'

import { isConversationMaxPermission } from '@/services/conversation-max-permission'
import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'
import { permissionFromCatalog } from '@/services/tool-catalog'
import { isVirtualLifeComputerAwarenessEnabled } from '@/services/virtual-life-computer-awareness'

export const SYSTEM_PERMISSION_KEYS = [
  'filesystem_read',
  'filesystem_write',
  'system',
  'system_admin',
  'terminal',
  'desktop_control',
  'browser',
  'camera',
  'tasks',
  'memory_read',
  'memory_write',
  'proactive',
  'voice',
  'execute',
] as const

export type SystemPermissionKey = (typeof SYSTEM_PERMISSION_KEYS)[number]
export type AgentSystemPermissions = Record<SystemPermissionKey, boolean>

export const SYSTEM_PERMISSION_OPTIONS: Array<{
  key: SystemPermissionKey
  label: string
  description: string
  defaultEnabled: boolean
}> = [
  {
    key: 'filesystem_read',
    label: '读取文件',
    description: '读取本机文件与目录（C 盘系统目录除外）',
    defaultEnabled: true,
  },
  {
    key: 'filesystem_write',
    label: '写入文件',
    description: '创建、修改或覆盖本机文件（C 盘系统目录除外）',
    defaultEnabled: false,
  },
  {
    key: 'system',
    label: '系统信息',
    description: '读取系统状态、运行中的程序和已安装软件（只读）',
    defaultEnabled: true,
  },
  {
    key: 'system_admin',
    label: '管理员权限',
    description: '以管理员身份执行命令（每次弹 UAC 确认）',
    defaultEnabled: false,
  },
  {
    key: 'terminal',
    label: '终端命令',
    description: '在本机执行命令，仍受终端审批模式限制',
    defaultEnabled: false,
  },
  {
    key: 'desktop_control',
    label: '桌面控制',
    description: '观察屏幕、移动鼠标、点击和输入原生应用（需开启本权限；开始后显示状态条）',
    defaultEnabled: false,
  },
  {
    key: 'browser',
    label: '浏览器操作',
    description: '搜索、打开网页、点击和填写页面',
    defaultEnabled: true,
  },
  {
    key: 'camera',
    label: '摄像头',
    description: '按需抓取一帧画面，不录像',
    defaultEnabled: false,
  },
  {
    key: 'tasks',
    label: '定时任务',
    description: '创建、查看、暂停或取消后台任务',
    defaultEnabled: true,
  },
  {
    key: 'memory_read',
    label: '读取记忆',
    description: '读取本地记忆索引和正文',
    defaultEnabled: true,
  },
  {
    key: 'memory_write',
    label: '自我记忆升级',
    description: '新增或迭代本地记忆与 Agent 学习成果',
    defaultEnabled: true,
  },
  {
    key: 'proactive',
    label: '主动发送',
    description: '发送主动消息和任务进度，仍受心跳开关限制',
    defaultEnabled: true,
  },
  {
    key: 'voice',
    label: '角色语音',
    description: '使用角色声音朗读回复',
    defaultEnabled: true,
  },
  {
    key: 'execute',
    label: '执行脚本',
    description: '在本机写并运行 node/php/python/powershell 脚本完成任务',
    defaultEnabled: false,
  },
]

/**
 * 只展示需要用户单独授权的敏感能力。
 * 默认开启的基础读取、浏览器、记忆和语音能力留在系统默认层，避免重复显示。
 */
export const SYSTEM_PERMISSION_USER_OPTIONS = SYSTEM_PERMISSION_OPTIONS.filter(
  (option) => !option.defaultEnabled,
)

const STORAGE_PREFIX = '0i0.agent-system-permissions.v1:'
const EMBODIMENT_DEFAULTS_MIGRATION_PREFIX =
  '0i0.agent-system-permissions-migrations.embodiment.v1:'
const listeners = new Set<() => void>()
const cache = new Map<number, AgentSystemPermissions>()
const FULL_ACCESS_PERMISSIONS = Object.freeze(
  Object.fromEntries(
    SYSTEM_PERMISSION_KEYS.map((key) => [key, true]),
  ) as AgentSystemPermissions,
)

function defaults(): AgentSystemPermissions {
  return Object.fromEntries(
    SYSTEM_PERMISSION_OPTIONS.map((option) => [
      option.key,
      option.defaultEnabled,
    ]),
  ) as AgentSystemPermissions
}

/**
 * 旧版本把所有本地执行能力默认设为 false。只迁移这一组“旧默认值”，
 * 用户后来单独调整过的其他组合保持原样。
 */
function isLegacySafeDefault(value: AgentSystemPermissions): boolean {
  return (
    value.filesystem_read &&
    !value.filesystem_write &&
    value.system &&
    !value.system_admin &&
    !value.terminal &&
    !value.desktop_control &&
    value.browser &&
    value.camera &&
    value.tasks &&
    value.memory_read &&
    value.memory_write &&
    value.proactive &&
    value.voice &&
    !value.execute
  )
}

function migrateLegacySafeDefaults(): void {
  if (typeof window === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key)
    }

    let changed = false
    for (const key of keys) {
      const migrationKey = `${EMBODIMENT_DEFAULTS_MIGRATION_PREFIX}${encodeURIComponent(key)}`
      if (window.localStorage.getItem(migrationKey) === '1') continue

      const raw = window.localStorage.getItem(key)
      if (!raw) {
        window.localStorage.setItem(migrationKey, '1')
        continue
      }
      try {
        const current = normalize(JSON.parse(raw) as unknown)
        if (isLegacySafeDefault(current)) {
          window.localStorage.setItem(
            key,
            JSON.stringify(defaults()),
          )
          changed = true
        }
      } catch {
        // 单个角色的损坏配置不影响其他角色迁移。
      }
      window.localStorage.setItem(migrationKey, '1')
    }
    if (changed) cache.clear()
  } catch {
    // 本地存储不可用时继续使用内存默认值。
  }
}

function normalize(
  value: unknown,
): AgentSystemPermissions {
  const base = defaults()
  if (!value || typeof value !== 'object') return base
  const row = value as Record<string, unknown>
  for (const key of SYSTEM_PERMISSION_KEYS) {
    if (typeof row[key] === 'boolean') base[key] = row[key]
  }
  return base
}

function storageKey(agentId: number): string {
  return `${STORAGE_PREFIX}${agentId}`
}

export function getAgentSystemPermissions(
  agentId: number | undefined,
  conversationId?: string | null,
): AgentSystemPermissions {
  /*
   * 「允许访问电脑」是当前会话的完整访问授权：
   * 文件、终端、浏览器、系统信息和桌面能力一次性放开。
   * 这不等于免审批：写入、删除、脚本执行等敏感动作仍由
   * ensureToolApproval 逐次拦截。
   */
  if (isVirtualLifeComputerAwarenessEnabled(conversationId)) {
    return FULL_ACCESS_PERMISSIONS
  }
  // 最大权限是设备级授权模式，覆盖角色级单项开关。这样切换账号或新建角色后
  // 不会继续继承其他角色残留的 false，项目文件、终端和本地工具也能立即使用。
  if (getTerminalApprovalMode() === 'full') return FULL_ACCESS_PERMISSIONS
  // 「最大权限」只对当前会话生效：同一角色在别的对话里仍按单项开关执行。
  if (isConversationMaxPermission(conversationId)) return FULL_ACCESS_PERMISSIONS

  migrateLegacySafeDefaults()

  const id = Number.isFinite(agentId) && Number(agentId) > 0
    ? Math.trunc(Number(agentId))
    : 0
  const cached = cache.get(id)
  if (cached) return cached

  let next = defaults()
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(storageKey(id))
      if (raw) next = normalize(JSON.parse(raw) as unknown)
    } catch {
      // 本地存储异常时使用默认权限。
    }
  }
  cache.set(id, next)
  return next
}

export function setAgentSystemPermission(
  agentId: number | undefined,
  key: SystemPermissionKey,
  enabled: boolean,
): AgentSystemPermissions {
  const current = getAgentSystemPermissions(agentId)
  if (current[key] === enabled) return current
  const next = { ...current, [key]: enabled }
  const id = Number.isFinite(agentId) && Number(agentId) > 0
    ? Math.trunc(Number(agentId))
    : 0
  cache.set(id, next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(id), JSON.stringify(next))
    } catch {
      // 当前运行期间仍保持设置。
    }
  }
  listeners.forEach((listener) => listener())
  return next
}

/** 开启该 Agent 的全部常规系统能力；Windows UAC 等系统边界仍由操作系统控制。 */
export function grantAllAgentSystemPermissions(
  agentId: number | undefined,
): AgentSystemPermissions {
  const id = Number.isFinite(agentId) && Number(agentId) > 0
    ? Math.trunc(Number(agentId))
    : 0
  const next = { ...FULL_ACCESS_PERMISSIONS }
  cache.set(id, next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(id), JSON.stringify(next))
    } catch {
      // 当前运行期间仍保持设置。
    }
  }
  listeners.forEach((listener) => listener())
  return next
}

export function isAgentSystemPermissionEnabled(
  agentId: number | undefined,
  key: SystemPermissionKey,
  conversationId?: string | null,
): boolean {
  return getAgentSystemPermissions(agentId, conversationId)[key]
}

export function permissionForTool(
  toolName: string,
): SystemPermissionKey | null {
  /*
   * 清单优先：新增工具在 tool-catalog.ts 登记一次即可生效，不用再动这条链。
   * 未登记的工具仍走下面的原规则——漏登记只会退回旧行为，不会变成无限制，
   * 所以迁移期是安全的。
   */
  const fromCatalog = permissionFromCatalog(toolName)
  if (fromCatalog !== undefined) return fromCatalog

  if (toolName === 'terminal_exec') return 'terminal'
  if (toolName === 'run_as_admin') return 'system_admin'
  if (toolName.startsWith('desktop_control_')) return 'desktop_control'
  if (
    toolName === 'desktop_observe' ||
    toolName === 'desktop_screenshot' ||
    toolName === 'desktop_act' ||
    toolName === 'desktop_wait' ||
    toolName === 'desktop_windows' ||
    toolName === 'desktop_focus'
  ) {
    return 'desktop_control'
  }
  if (
    toolName === 'desktop_system_info' ||
    toolName === 'desktop_system_status' ||
    toolName === 'desktop_running_apps' ||
    toolName === 'desktop_installed_apps' ||
    toolName === 'desktop_now_playing'
  ) {
    return 'system'
  }
  if (
    toolName === 'run_script' ||
    toolName === 'run_server_script' ||
    toolName === 'run_skill_script' ||
    // 造工具等于造一个可执行体，权限口径与本机脚本执行一致。
    toolName === 'create_client_tool' ||
    toolName === 'delete_client_tool'
  ) {
    return 'execute'
  }
  if (toolName === 'camera_look') return 'camera'
  if (toolName === 'speak_text' || toolName === 'adjust_voice') return 'voice'
  if (
    toolName === 'send_proactive_message' ||
    toolName === 'send_progress_message'
  ) {
    return 'proactive'
  }
  if (toolName === 'write_local_memory') return 'memory_write'
  if (toolName === 'remember_memory') return 'memory_write'
  if (toolName === 'read_local_memory') return 'memory_read'
  if (
    toolName === 'save_agent_learning' ||
    toolName === 'create_client_skill' ||
    toolName === 'manage_client_skill'
  ) {
    return 'memory_write'
  }
  if (
    toolName === 'create_scheduled_task' ||
    toolName === 'list_scheduled_tasks' ||
    toolName === 'resolve_scheduled_task'
  ) {
    return 'tasks'
  }
  if (toolName === 'desktop_write_file') return 'filesystem_write'
  if (toolName === 'computer_use') {
    return 'desktop_control'
  }
  if (toolName === 'desktop_open_path') return 'filesystem_read'
  if (
    toolName === 'desktop_read_file' ||
    toolName === 'desktop_parse_document' ||
    toolName === 'desktop_list_dir' ||
    toolName === 'desktop_search_files' ||
    toolName === 'desktop_list_roots' ||
    toolName === 'desktop_get_skill_workspace' ||
    toolName === 'load_skill'
  ) {
    return 'filesystem_read'
  }
  if (
    toolName.startsWith('browser_') ||
    toolName === 'open_webpage' ||
    toolName === 'open_desktop_browser' ||
    // 界面层的「展开浏览器」同样属于浏览器操作；收起只是让出空间，不拦。
    toolName === 'client_open_browser'
  ) {
    return 'browser'
  }
  return null
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAgentSystemPermissions(agentId: number | undefined) {
  return useSyncExternalStore(
    subscribe,
    () => getAgentSystemPermissions(agentId),
    () => getAgentSystemPermissions(agentId),
  )
}
