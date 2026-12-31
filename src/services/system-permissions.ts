import { useSyncExternalStore } from 'react'

import {
  isConversationMaxPermission,
  subscribeConversationMaxPermission,
} from '@/services/conversation-max-permission'
import {
  getTerminalApprovalMode,
  subscribeTerminalApprovalMode,
} from '@/services/terminal-approval-mode'
import { permissionFromCatalog } from '@/services/tool-catalog'
import {
  isVirtualLifeComputerAwarenessEnabled,
  subscribeVirtualLifeComputerAwareness,
} from '@/services/virtual-life-computer-awareness'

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
/** 全局统一权限（2026-12-31 起不再按角色）：所有角色共用这一份。 */
const GLOBAL_STORAGE_KEY = '0i0.global-system-permissions.v1'
const EMBODIMENT_DEFAULTS_MIGRATION_PREFIX =
  '0i0.agent-system-permissions-migrations.embodiment.v1:'
const listeners = new Set<() => void>()
let globalCache: AgentSystemPermissions | null = null
let revision = 0
let syncBound = false

function emit(): void {
  revision += 1
  listeners.forEach((listener) => listener())
}

/**
 * 跨窗口同步 + 覆盖层联动：
 * - 其它窗口改了单项权限（storage 事件）时失效本窗口缓存；
 * - 终端审批模式 / 电脑访问 / 会话最大权限变化会改变「生效值」，
 *   同样通知订阅者重读，避免设置页与对话页各看一份旧状态。
 */
function bindSync(): void {
  if (syncBound || typeof window === 'undefined') return
  syncBound = true
  window.addEventListener('storage', (event) => {
    if (event.key === null) {
      globalCache = null
      emit()
      return
    }
    if (event.key !== GLOBAL_STORAGE_KEY && !event.key.startsWith(STORAGE_PREFIX)) return
    globalCache = null
    emit()
  })
  subscribeTerminalApprovalMode(emit)
  subscribeVirtualLifeComputerAwareness(emit)
  subscribeConversationMaxPermission(emit)
}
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
    if (changed) globalCache = null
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

/**
 * 覆盖层来源：任一命中，生效权限全部开启，单项开关（raw）不被改写。
 * - computer-awareness：该会话「允许访问电脑」
 * - terminal-full：终端审批模式为「最大权限」（设备级全局）
 * - conversation-max：该会话「最大权限」
 */
export type PermissionOverrideSource =
  | 'computer-awareness'
  | 'terminal-full'
  | 'conversation-max'

export const PERMISSION_OVERRIDE_LABELS: Record<
  PermissionOverrideSource,
  string
> = {
  'computer-awareness': '该会话已允许访问电脑',
  'terminal-full': '终端审批为最大权限（全局）',
  'conversation-max': '该会话已开启最大权限',
}

export function getPermissionOverrideSources(
  conversationId?: string | null,
): PermissionOverrideSource[] {
  bindSync()
  const sources: PermissionOverrideSource[] = []
  if (isVirtualLifeComputerAwarenessEnabled(conversationId)) {
    sources.push('computer-awareness')
  }
  if (getTerminalApprovalMode() === 'full') sources.push('terminal-full')
  if (isConversationMaxPermission(conversationId)) {
    sources.push('conversation-max')
  }
  return sources
}

/**
 * 存量按角色记录收敛成全局初始值（只在全局键不存在时跑一次）：
 * 取更保守的一边——默认开的项任一角色关过就关，敏感项全部角色都开才开。
 * 旧的按角色记录保留不动，不再被判定读取。
 */
function migrateLegacyToGlobal(): AgentSystemPermissions {
  const base = defaults()
  if (typeof window === 'undefined') return base
  const records: AgentSystemPermissions[] = []
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      const raw = window.localStorage.getItem(key)
      if (!raw) continue
      try {
        records.push(normalize(JSON.parse(raw) as unknown))
      } catch {
        // 单条损坏记录不影响收敛。
      }
    }
  } catch {
    return base
  }
  if (records.length === 0) return base
  for (const option of SYSTEM_PERMISSION_OPTIONS) {
    base[option.key] = option.defaultEnabled
      ? records.every((record) => record[option.key])
      : records.every((record) => record[option.key])
  }
  return base
}

/**
 * raw 存储值：全局统一单项开关（不再按角色），不含任何覆盖层。
 * agentId 参数保留兼容旧调用方，判定不再区分角色。
 */
export function getRawAgentSystemPermissions(
  agentId?: number,
): AgentSystemPermissions {
  void agentId
  bindSync()
  migrateLegacySafeDefaults()
  if (globalCache) return globalCache

  let next: AgentSystemPermissions | null = null
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(GLOBAL_STORAGE_KEY)
      if (raw) {
        next = normalize(JSON.parse(raw) as unknown)
      } else {
        next = migrateLegacyToGlobal()
        window.localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify(next))
      }
    } catch {
      // 本地存储异常时使用内存值。
    }
  }
  globalCache = next ?? defaults()
  return globalCache
}

export function getGlobalSystemPermissions(): AgentSystemPermissions {
  return getRawAgentSystemPermissions()
}

export interface AgentPermissionState {
  /** 用户保存的单项开关 */
  raw: AgentSystemPermissions
  /** 实际生效值（覆盖层命中时全部开启） */
  effective: AgentSystemPermissions
  /** 命中的覆盖层来源，空数组表示按 raw 生效 */
  overrideSources: PermissionOverrideSource[]
  overridden: boolean
}

export function getAgentPermissionState(
  agentId: number | undefined,
  conversationId?: string | null,
): AgentPermissionState {
  const raw = getRawAgentSystemPermissions(agentId)
  const overrideSources = getPermissionOverrideSources(conversationId)
  const overridden = overrideSources.length > 0
  return {
    raw,
    effective: overridden ? FULL_ACCESS_PERMISSIONS : raw,
    overrideSources,
    overridden,
  }
}

/**
 * effective 生效值：工具执行链统一读这一份。
 * 「允许访问电脑」/ 终端最大权限 / 会话最大权限任一命中即全部放开；
 * 这不等于免审批，敏感动作仍由 ensureToolApproval 逐次拦截。
 * 注意：生效全开绝不回写 raw，覆盖层关闭后恢复用户原来的单项设置。
 */
export function getAgentSystemPermissions(
  agentId: number | undefined,
  conversationId?: string | null,
): AgentSystemPermissions {
  return getAgentPermissionState(agentId, conversationId).effective
}

/** 只改全局 raw 单项开关（agentId 兼容保留）；覆盖层开启期间改动也会保存。 */
export function setGlobalSystemPermission(
  key: SystemPermissionKey,
  enabled: boolean,
): AgentSystemPermissions {
  return setAgentSystemPermission(undefined, key, enabled)
}

export function setAgentSystemPermission(
  agentId: number | undefined,
  key: SystemPermissionKey,
  enabled: boolean,
): AgentSystemPermissions {
  const current = getRawAgentSystemPermissions(agentId)
  if (current[key] === enabled) return current
  void agentId
  const next = { ...current, [key]: enabled }
  globalCache = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // 当前运行期间仍保持设置。
    }
  }
  emit()
  return next
}

/**
 * 显式把全局 raw 单项开关全部打开（用户主动操作时才可调用）。
 * 覆盖层（最大权限等）不走这里，避免把临时全开刷成永久基线。
 * Windows UAC 等系统边界仍由操作系统控制。
 */
export function grantAllAgentSystemPermissions(
  agentId: number | undefined,
): AgentSystemPermissions {
  void agentId
  const next = { ...FULL_ACCESS_PERMISSIONS }
  globalCache = next
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // 当前运行期间仍保持设置。
    }
  }
  emit()
  return next
}

/** 本机有单项权限记录的角色 id（设置页汇总用，含未关联的 0）。 */
export function listLocalPermissionAgentIds(): number[] {
  if (typeof window === 'undefined') return []
  const ids: number[] = []
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      const id = Number(key.slice(STORAGE_PREFIX.length))
      if (Number.isFinite(id) && id >= 0) ids.push(Math.trunc(id))
    }
  } catch {
    return []
  }
  return [...new Set(ids)].sort((a, b) => a - b)
}

/** 退出登录 / 切换账号时清空全部角色单项权限（含内存缓存与迁移标记）。 */
export function clearAllAgentSystemPermissions(): void {
  globalCache = null
  if (typeof window !== 'undefined') {
    try {
      const keys: string[] = []
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index)
        if (
          key === GLOBAL_STORAGE_KEY ||
          key?.startsWith(STORAGE_PREFIX) ||
          key?.startsWith(EMBODIMENT_DEFAULTS_MIGRATION_PREFIX)
        ) {
          keys.push(key)
        }
      }
      for (const key of keys) window.localStorage.removeItem(key)
    } catch {
      // 内存缓存已清空，本次运行内恢复默认权限。
    }
  }
  emit()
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
  bindSync()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 生效值订阅（工具/面板展示实际权限时用）。 */
export function useAgentSystemPermissions(
  agentId: number | undefined,
  conversationId?: string | null,
) {
  return useSyncExternalStore(
    subscribe,
    () => getAgentSystemPermissions(agentId, conversationId),
    () => getAgentSystemPermissions(agentId, conversationId),
  )
}

/** raw 单项开关订阅（开关控件显示保存值时用）。 */
export function useRawAgentSystemPermissions(agentId: number | undefined) {
  return useSyncExternalStore(
    subscribe,
    () => getRawAgentSystemPermissions(agentId),
    () => getRawAgentSystemPermissions(agentId),
  )
}

/**
 * raw + effective + 覆盖原因。先订阅版本号再计算，
 * 避免每次渲染生成新对象导致 useSyncExternalStore 循环。
 */
export function useAgentPermissionState(
  agentId: number | undefined,
  conversationId?: string | null,
): AgentPermissionState {
  useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  )
  return getAgentPermissionState(agentId, conversationId)
}

/** 权限集合版本号：列表型展示（本机记录角色）订阅它再重读。 */
export function useSystemPermissionsRevision(): number {
  return useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  )
}
