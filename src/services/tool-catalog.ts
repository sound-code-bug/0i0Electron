import type { SystemPermissionKey } from './system-permissions'

/**
 * 工具元数据清单：别名、权限、是否常驻的唯一来源。
 *
 * 背景：新增一个工具原本要改六处——`getDialogueToolDefs` 里加 schema、
 * `agent-tools.ts` 别名表、`permissionForTool` 的 if 链、`capability-groups.ts`
 * 的能力组、`ROUTE_ALWAYS_KEEP` 常驻集合，漏一处就是「工具下发了但调不动」
 * 或「权限没兜住」。这里把后三类集中成一份表，加工具时只需登记一条。
 *
 * 工具 schema 本身仍由各模块导出（desktop/terminal/browser…），
 * 因为它们的 parameters 是一大段结构化定义，搬进表格反而更难读。
 */
export interface ToolCatalogEntry {
  /** 真实工具名，必须与 schema 里的 function.name 一致 */
  name: string
  /** 旧名兼容：模型或历史消息可能用这些名字调用 */
  aliases?: string[]
  /** 需要哪个系统权限；不填表示不受权限门禁限制 */
  permission?: SystemPermissionKey
  /** 路由裁剪时是否必须保留（没有它模型就失去基础操作能力或自救入口） */
  alwaysKeep?: boolean
}

/**
 * 前缀 → 权限。用于成组命名的工具（desktop_control_*、browser_*），
 * 避免为每个动作单列一条；精确条目优先于前缀。
 */
export const TOOL_PERMISSION_PREFIXES: ReadonlyArray<
  readonly [prefix: string, permission: SystemPermissionKey]
> = [
  ['desktop_control_', 'desktop_control'],
  ['browser_', 'browser'],
]

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = [
  // ── 能力发现与交互（常驻，无权限门禁） ──────────────────────────────
  { name: 'list_capabilities', alwaysKeep: true },
  { name: 'load_capability', alwaysKeep: true },
  { name: 'load_skill', alwaysKeep: true },
  { name: 'ask_user_choice', alwaysKeep: true },
  { name: 'request_user_approval', alwaysKeep: true },
  { name: 'send_progress_message', permission: 'proactive', alwaysKeep: true },
  { name: 'send_proactive_message', permission: 'proactive' },

  // ── 文件系统 ───────────────────────────────────────────────────────
  // 读写分离：读四个常驻，因为「先看一眼」是绝大多数任务的起点；
  // 写只给桌面写入，避免模型在没被要求的情况下改动文件。
  { name: 'desktop_read_file', aliases: ['read_file'], permission: 'filesystem_read', alwaysKeep: true },
  { name: 'desktop_write_file', aliases: ['write_file'], permission: 'filesystem_write', alwaysKeep: true },
  { name: 'desktop_list_dir', aliases: ['list_dir'], permission: 'filesystem_read', alwaysKeep: true },
  { name: 'desktop_search_files', aliases: ['search_files'], permission: 'filesystem_read', alwaysKeep: true },
  { name: 'desktop_open_path', aliases: ['open_path'], permission: 'filesystem_read' },
  { name: 'desktop_parse_document', aliases: ['parse_document'], permission: 'filesystem_read' },
  // 原本没有设权限门禁，这里保持等价，不在迁移时顺手收紧（另开改动再议）。
  { name: 'desktop_active_file', aliases: ['active_file'] },
  { name: 'desktop_list_roots', permission: 'filesystem_read' },
  { name: 'desktop_workspace_map', permission: 'filesystem_read', alwaysKeep: true },
  { name: 'desktop_get_skill_workspace', permission: 'filesystem_read' },

  // ── 终端与脚本执行 ─────────────────────────────────────────────────
  { name: 'terminal_exec', aliases: ['run_command'], permission: 'terminal', alwaysKeep: true },
  { name: 'run_as_admin', permission: 'system_admin' },
  { name: 'run_script', permission: 'execute' },
  { name: 'run_server_script', permission: 'execute' },
  { name: 'run_skill_script', permission: 'execute' },
  // 造工具等于造一个可执行体，权限口径与本机脚本执行一致。
  { name: 'create_client_tool', permission: 'execute', alwaysKeep: true },
  { name: 'delete_client_tool', permission: 'execute' },

  // ── 桌面控制（含 computer_use 高层封装） ────────────────────────────
  { name: 'computer_use', permission: 'desktop_control' },
  { name: 'desktop_observe', permission: 'desktop_control' },
  { name: 'desktop_screenshot', permission: 'desktop_control' },
  { name: 'desktop_act', permission: 'desktop_control' },
  { name: 'desktop_wait', permission: 'desktop_control' },
  { name: 'desktop_windows', permission: 'desktop_control' },
  { name: 'desktop_focus', permission: 'desktop_control' },
  // 只读电脑感知：会话授权后常驻，让虚拟生命能自主决定看一眼。
  { name: 'desktop_peek', alwaysKeep: true },

  // ── 系统信息（只读） ───────────────────────────────────────────────
  { name: 'desktop_system_info', permission: 'system' },
  { name: 'desktop_system_status', permission: 'system' },
  { name: 'desktop_running_apps', permission: 'system' },
  { name: 'desktop_installed_apps', permission: 'system' },
  { name: 'desktop_now_playing', permission: 'system' },

  // ── 浏览器 / 联网 ──────────────────────────────────────────────────
  // web_search / web_fetch 不设权限门禁：关了联网查询时由工具集整体剔除，
  // 不走权限这条线。常驻是为了「随口让我查一下」不必先选能力组。
  { name: 'web_search', alwaysKeep: true },
  { name: 'web_fetch', alwaysKeep: true },
  // 天气常驻：「今天冷不冷」这类随口问不该先选能力组。
  // 城市由模型判断（对话/记忆里有就用，没有就调工具拿 need_city 再问用户），
  // 工具本身不设默认城市。
  { name: 'weather_now', alwaysKeep: true },
  { name: 'open_webpage', permission: 'browser' },
  { name: 'open_desktop_browser', permission: 'browser' },

  // ── 客户端界面操作（常驻：一句「打开浏览器/换深色」就该立刻执行） ─────
  { name: 'client_open_browser', permission: 'browser', alwaysKeep: true },
  { name: 'client_close_browser', alwaysKeep: true },
  { name: 'client_switch_panel', alwaysKeep: true },
  { name: 'client_navigate', alwaysKeep: true },
  { name: 'client_set_theme', alwaysKeep: true },
  { name: 'client_scroll_messages', alwaysKeep: true },
  { name: 'client_highlight', alwaysKeep: true },
  { name: 'client_copy_text', alwaysKeep: true },
  // DOM 级页面操作是低频重操作（单 schema 约 3000 字），闲聊不需要；
  // 从常驻改为由 browser 能力组按需展开。
  { name: 'client_dom_snapshot' },
  { name: 'client_dom_act' },

  // ── 记忆 ───────────────────────────────────────────────────────────
  // remember_memory 常驻：「记住这件事」随时可能发生，被裁掉就只能写成本地笔记。
  { name: 'remember_memory', permission: 'memory_write', alwaysKeep: true },
  { name: 'write_local_memory', permission: 'memory_write' },
  { name: 'read_local_memory', permission: 'memory_read' },
  { name: 'save_agent_learning', permission: 'memory_write' },
  { name: 'create_client_skill', permission: 'memory_write' },
  { name: 'manage_client_skill', permission: 'memory_write' },

  // ── 定时任务 ───────────────────────────────────────────────────────
  { name: 'create_scheduled_task', permission: 'tasks' },
  { name: 'list_scheduled_tasks', permission: 'tasks' },
  { name: 'resolve_scheduled_task', permission: 'tasks' },

  // ── 语音与音色（voice 组内，非常驻：模型 load_capability(key="voice") 后展开；
  //    schema 在 voice-tools.ts，发语音/试听必带 emotion+intensity） ──
  { name: 'speak_text', permission: 'voice' },
  { name: 'adjust_voice', permission: 'voice' },

  // ── 图片/视频/头像（media 组内，非常驻：模型 load_capability(key="media") 后展开） ──
  { name: 'set_agent_avatar' },
  { name: 'generate_image' },
  { name: 'generate_selfie' },
  { name: 'generate_video' },

  // ── 其他 ───────────────────────────────────────────────────────────
  { name: 'camera_look', permission: 'camera' },
  { name: 'call_api', alwaysKeep: true },
]

/** 旧名 → 真实名，由清单派生 */
export const TOOL_NAME_ALIASES: Record<string, string> = Object.fromEntries(
  TOOL_CATALOG.filter((entry) => entry.aliases?.length).flatMap((entry) =>
    (entry.aliases ?? []).map((alias) => [alias, entry.name] as const),
  ),
)

/** 路由裁剪时必须保留的工具名，由清单派生 */
export const ALWAYS_KEEP_TOOL_NAMES: readonly string[] = TOOL_CATALOG.filter(
  (entry) => entry.alwaysKeep,
).map((entry) => entry.name)

/**
 * 「执行优先」模式下的核心工具集（精确白名单）。
 *
 * 执行优先既不能走对话优先的预路由裁剪（会漏掉 files/desktop 组，模型手里
 * 没工具），也不能把全部 74 个工具一次性下发（实测输入顶到 77663 字符，
 * 撞上 qwen 32768 上限直接 400）。这里挑一组精简但覆盖完整执行闭环的
 * 工具：读/写/搜索/列目录、终端、桌面操作、浏览器核心、脚本、能力选择。
 * 数量控制在 ~25 个，体积安全，且能覆盖“帮我在电脑上做某事”的全流程。
 */
export const EXECUTION_CORE_TOOL_NAMES: readonly string[] = [
  // 能力发现 / 交互兜底（常驻）
  'list_capabilities',
  'load_capability',
  'load_skill',
  'ask_user_choice',
  'request_user_approval',
  'send_progress_message',
  'call_api',
  // 文件系统：读、写、搜索、列目录、打开、解析文档
  'desktop_read_file',
  'desktop_write_file',
  'desktop_search_files',
  'desktop_list_dir',
  'desktop_list_roots',
  'desktop_open_path',
  'desktop_parse_document',
  // 终端与脚本
  'terminal_exec',
  'run_script',
  'run_skill_script',
  'create_client_tool',
  // 桌面操作闭环：高层 computer_use + 逐动作 desktop_act + 观察
  'computer_use',
  'desktop_control_start',
  'desktop_control_stop',
  'desktop_observe',
  'desktop_act',
  'desktop_wait',
  'desktop_windows',
  'desktop_focus',
  // 浏览器核心
  'web_search',
  'web_fetch',
  'open_webpage',
  'open_desktop_browser',
  'browser_snapshot',
  'browser_click',
  'browser_type',
  'browser_read',
  // 本地技能
]

const EXECUTION_CORE_SET = new Set<string>(EXECUTION_CORE_TOOL_NAMES)

export function isExecutionCoreTool(name: string): boolean {
  return EXECUTION_CORE_SET.has(name)
}

const PERMISSION_BY_NAME = new Map<string, SystemPermissionKey>(
  TOOL_CATALOG.filter((entry) => entry.permission).map((entry) => [
    entry.name,
    entry.permission as SystemPermissionKey,
  ]),
)

/**
 * 按清单查权限。
 *
 * 返回 `undefined` 表示「清单里没有这条」，交给调用方决定是否走兜底；
 * 返回 `null` 表示「明确不受权限门禁限制」（例如 web_search）。
 */
export function permissionFromCatalog(
  toolName: string,
): SystemPermissionKey | null | undefined {
  const exact = PERMISSION_BY_NAME.get(toolName)
  if (exact) return exact
  for (const [prefix, permission] of TOOL_PERMISSION_PREFIXES) {
    if (toolName.startsWith(prefix)) return permission
  }
  return undefined
}
