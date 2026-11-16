import { useSyncExternalStore } from 'react'

import { getTerminalApprovalMode } from '@/services/terminal-approval-mode'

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
}> = [
  {
    key: 'filesystem_read',
    label: '读取文件',
    description: '读取本机文件与目录（C 盘系统目录除外）',
  },
  {
    key: 'filesystem_write',
    label: '写入文件',
    description: '创建、修改或覆盖本机文件（C 盘系统目录除外）',
  },
  {
    key: 'system',
    label: '系统信息',
    description: '读取系统状态、运行中的程序和已安装软件（只读）',
  },
  {
    key: 'system_admin',
    label: '管理员权限',
    description: '以管理员身份执行命令（每次弹 UAC 确认）',
  },
  {
    key: 'terminal',
    label: '终端命令',
    description: '在本机执行命令，仍受终端审批模式限制',
  },
  {
    key: 'desktop_control',
    label: '桌面控制',
    description: '观察屏幕、移动鼠标、点击和输入原生应用（需开启本权限；开始后显示状态条）',
  },
  {
    key: 'browser',
    label: '浏览器操作',
    description: '搜索、打开网页、点击和填写页面',
  },
  {
    key: 'camera',
    label: '摄像头',
    description: '按需抓取一帧画面，不录像',
  },
  {
    key: 'tasks',
    label: '定时任务',
    description: '创建、查看、暂停或取消后台任务',
  },
  {
    key: 'memory_read',
    label: '读取记忆',
    description: '读取本地记忆索引和正文',
  },
  {
    key: 'memory_write',
    label: '自我记忆升级',
    description: '新增或迭代本地记忆与 Agent 学习成果',
  },
  {
    key: 'proactive',
    label: '主动发送',
    description: '发送主动消息和任务进度，仍受心跳开关限制',
  },
  {
    key: 'voice',
    label: '角色语音',
    description: '使用角色声音朗读回复',
  },
  {
    key: 'execute',
    label: '执行脚本',
    description: '在本机写并运行 node/php/python/powershell 脚本完成任务',
  },
]

const STORAGE_PREFIX = '0i0.agent-system-permissions.v1:'
const listeners = new Set<() => void>()
const cache = new Map<number, AgentSystemPermissions>()
const FULL_ACCESS_PERMISSIONS = Object.freeze(
  Object.fromEntries(
    SYSTEM_PERMISSION_KEYS.map((key) => [key, true]),
  ) as AgentSystemPermissions,
)

/**
 * 新装/未配置时的默认权限：读、聊天、记忆、浏览器等保持可用；
 * 终端、桌面控制、系统管理员、脚本执行、文件写入默认关闭，
 * 由用户在权限面板里显式开启，避免提示注入直接拿到本机执行能力。
 */
const SAFE_DEFAULT_OFF: SystemPermissionKey[] = [
  'system_admin',
  'terminal',
  'desktop_control',
  'execute',
  'filesystem_write',
]

function defaults(): AgentSystemPermissions {
  return Object.fromEntries(
    SYSTEM_PERMISSION_KEYS.map((key) => [key, !SAFE_DEFAULT_OFF.includes(key)]),
  ) as AgentSystemPermissions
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
): AgentSystemPermissions {
  // 完全访问是设备级授权模式，覆盖角色级单项开关。这样切换账号或新建角色后
  // 不会继续继承其他角色残留的 false，项目文件、终端和本地工具也能立即使用。
  if (getTerminalApprovalMode() === 'full') return FULL_ACCESS_PERMISSIONS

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
  const next = defaults()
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
): boolean {
  return getAgentSystemPermissions(agentId)[key]
}

export function permissionForTool(
  toolName: string,
): SystemPermissionKey | null {
  if (toolName === 'terminal_exec') return 'terminal'
  if (toolName === 'run_as_admin') return 'system_admin'
  if (toolName.startsWith('desktop_control_')) return 'desktop_control'
  if (
    toolName === 'desktop_observe' ||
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
    toolName === 'run_skill_script'
  ) {
    return 'execute'
  }
  if (toolName === 'camera_look') return 'camera'
  if (toolName === 'speak_text') return 'voice'
  if (
    toolName === 'send_proactive_message' ||
    toolName === 'send_progress_message'
  ) {
    return 'proactive'
  }
  if (toolName === 'write_local_memory') return 'memory_write'
  if (toolName === 'read_local_memory') return 'memory_read'
  if (
    toolName === 'save_agent_learning' ||
    toolName === 'create_client_skill'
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
  if (
    toolName === 'desktop_control' ||
    toolName === 'computer_use' ||
    toolName === 'wechat_send'
  ) {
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
    toolName === 'load_local_skill'
  ) {
    return 'filesystem_read'
  }
  if (
    toolName.startsWith('browser_') ||
    toolName === 'open_webpage' ||
    toolName === 'open_desktop_browser' ||
    toolName === 'web_search' ||
    toolName === 'web_fetch'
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
